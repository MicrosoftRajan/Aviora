'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { LipSyncData } from '@/hooks/useLipSync';

// ARKit/Oculus viseme code -> morph target name (ReadyPlayer.me)
const VISEME_TO_MORPH: Record<string, string> = {
  A: 'viseme_PP',
  B: 'viseme_FF',
  C: 'viseme_TH',
  D: 'viseme_aa',
  E: 'viseme_O',
  F: 'viseme_U',
  G: 'viseme_kk',
  H: 'viseme_I',
  X: 'viseme_sil',
};

const DEFAULT_AVATAR_URL =
  'https://models.readyplayer.me/65a8dba831b23abb4f401bae.glb?morphTargets=ARKit&quality=medium';

type ThreeAvatarProps = {
  lipSyncRef: React.RefObject<LipSyncData>;
  skinColor?: string;
  shirtColor?: string;
  accentColor?: string;
  avatarUrl?: string;
};

const ThreeAvatar = ({
  lipSyncRef,
  skinColor = '#f5d7c4',
  shirtColor = '#3b82f6',
  accentColor = '#10b981',
  avatarUrl = DEFAULT_AVATAR_URL,
}: ThreeAvatarProps) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mouthTargetValuesRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 300;
    const height = container.clientHeight || 300;

    const scene = new THREE.Scene();
    scene.background = null;

    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 100);
    camera.position.set(0, 1.2, 2.5);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
    directionalLight.position.set(2, 5, 3);
    scene.add(directionalLight);

    let avatarGroup: THREE.Group | null = null;
    let fallbackScene: THREE.Group | null = null;

    const lerpMorphTarget = (
      mesh: THREE.SkinnedMesh,
      targetName: string,
      value: number,
      speed: number
    ) => {
      const dict = mesh.morphTargetDictionary;
      if (!dict) return;
      const idx = dict[targetName];
      if (idx === undefined || mesh.morphTargetInfluences === undefined) return;
      const current = mesh.morphTargetInfluences[idx] ?? 0;
      mesh.morphTargetInfluences[idx] = THREE.MathUtils.lerp(current, value, speed);
    };

    const smoothMouthTarget = (
      mesh: THREE.SkinnedMesh,
      targetName: string,
      targetValue: number,
      deltaTime: number
    ) => {
      const key = `${mesh.uuid}-${targetName}`;
      let current = mouthTargetValuesRef.current[key] ?? 0;
      const speed = targetValue > current ? 15 : 18;
      current = THREE.MathUtils.lerp(current, targetValue, 1 - Math.exp(-speed * deltaTime));
      mouthTargetValuesRef.current[key] = current;
      lerpMorphTarget(mesh, targetName, current, 0.9);
    };

    const applyLipSync = (deltaTime: number) => {
      const data = lipSyncRef?.current;
      if (!data) return;

      scene.traverse((child: THREE.Object3D) => {
        if (!(child as THREE.SkinnedMesh).isSkinnedMesh) return;
        const mesh = child as THREE.SkinnedMesh;
        const dict = mesh.morphTargetDictionary;
        if (!dict || !mesh.morphTargetInfluences) return;

        const audioLevel = data.audioLevel;
        const viseme = data.viseme;
        const mouthOpen = data.mouthOpen;
        const jawOpen = data.jawOpen;

        if (audioLevel > 0.01) {
          const visemeTarget = VISEME_TO_MORPH[viseme];
          if (visemeTarget && dict[visemeTarget] !== undefined) {
            const intensity = Math.min(audioLevel * 2, 1);
            lerpMorphTarget(mesh, visemeTarget, intensity, 0.8);
          }

          const jawIdx = dict['jawOpen'];
          if (jawIdx !== undefined) {
            smoothMouthTarget(mesh, 'jawOpen', Math.min(jawOpen * 3, 1), deltaTime);
          }

          const mouthOpenIdx = dict['mouthOpen'];
          if (mouthOpenIdx !== undefined) {
            smoothMouthTarget(mesh, 'mouthOpen', Math.min(mouthOpen * 2, 1), deltaTime);
          }

          const mouthLeft = dict['mouthLeft'];
          const mouthRight = dict['mouthRight'];
          if (mouthLeft !== undefined) {
            smoothMouthTarget(mesh, 'mouthLeft', audioLevel * 0.8, deltaTime);
          }
          if (mouthRight !== undefined) {
            smoothMouthTarget(mesh, 'mouthRight', audioLevel * 0.8, deltaTime);
          }
        } else {
          Object.keys(VISEME_TO_MORPH).forEach((v) => {
            const name = VISEME_TO_MORPH[v];
            if (dict[name] !== undefined) lerpMorphTarget(mesh, name, 0, 0.2);
          });
          if (dict['jawOpen'] !== undefined) smoothMouthTarget(mesh, 'jawOpen', 0.02, deltaTime);
          if (dict['mouthOpen'] !== undefined) smoothMouthTarget(mesh, 'mouthOpen', 0.01, deltaTime);
        }
      });
    };

    const createFallbackAvatar = () => {
      const group = new THREE.Group();
      const skinMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(skinColor),
        roughness: 0.6,
        metalness: 0.1,
      });
      const shirtMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(shirtColor),
        roughness: 0.4,
        metalness: 0.2,
      });
      const accentMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(accentColor),
        roughness: 0.3,
        metalness: 0.4,
      });

      const head = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), skinMat);
      head.position.set(0, 1.6, 0);
      group.add(head);

      const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
      const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 16), eyeMat);
      leftEye.position.set(-0.25, 1.8, 0.51);
      group.add(leftEye);
      const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 16), eyeMat);
      rightEye.position.set(0.25, 1.8, 0.51);
      group.add(rightEye);

      const mouthGeo = new THREE.BoxGeometry(0.6, 0.18, 0.05);
      const mouthMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.3 });
      const mouth = new THREE.Mesh(mouthGeo, mouthMat);
      mouth.position.set(0, 1.4, 0.52);
      group.add(mouth);

      const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.6, 0.9), shirtMat);
      body.position.set(0, 0.4, 0);
      group.add(body);

      const armGeo = new THREE.BoxGeometry(0.35, 1.3, 0.5);
      group.add(new THREE.Mesh(armGeo, skinMat).translateX(-0.9).translateY(0.55));
      group.add(new THREE.Mesh(armGeo, skinMat).translateX(0.9).translateY(0.55));

      const legGeo = new THREE.BoxGeometry(0.45, 1.3, 0.6);
      group.add(new THREE.Mesh(legGeo, accentMat).translateX(-0.35).translateY(-0.8));
      group.add(new THREE.Mesh(legGeo, accentMat).translateX(0.35).translateY(-0.8));

      group.position.y = -0.3;
      return { group, mouth };
    };

    const loader = new GLTFLoader();
    loader.load(
      avatarUrl,
      (gltf: { scene: THREE.Group }) => {
        avatarGroup = gltf.scene;
        avatarGroup.scale.setScalar(1.2);
        avatarGroup.position.y = -0.5;
        scene.add(avatarGroup);
      },
      undefined,
      () => {
        const { group, mouth } = createFallbackAvatar();
        fallbackScene = group;
        fallbackMouth = mouth;
        scene.add(fallbackScene);
      }
    );

    const clock = new THREE.Clock();
    let frameId: number;
    let fallbackMouth: THREE.Mesh | null = null;

    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const deltaTime = clock.getDelta();

      if (avatarGroup) {
        avatarGroup.rotation.y = Math.sin(clock.elapsedTime * 0.3) * 0.1;
        applyLipSync(deltaTime);
      } else if (fallbackScene) {
        fallbackScene.rotation.y = Math.sin(clock.elapsedTime * 0.3) * 0.15;
        const data = lipSyncRef?.current;
        if (data && fallbackMouth) {
          const targetScale = data.audioLevel > 0.01 ? 1 + data.mouthOpen * 1.2 : 0.15;
          fallbackMouth.scale.y += (targetScale - fallbackMouth.scale.y) * 0.25;
        }
      }

      renderer.render(scene, camera);
    };

    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 300;
      const h = container.clientHeight || 300;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(frameId);
      renderer.dispose();
      container.removeChild(renderer.domElement);
      scene.traverse((obj: THREE.Object3D) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m: THREE.Material) => m.dispose());
          else obj.material.dispose();
        }
      });
    };
  }, [skinColor, shirtColor, accentColor, avatarUrl, lipSyncRef]);

  return (
    <div ref={containerRef} className="w-full h-full" style={{ minHeight: 260 }} />
  );
};

export default ThreeAvatar;
