import { Html, OrbitControls, Sparkles } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { STEPS, useStats, VERDICT_HEX } from "../lib/useStats";
import type { Source } from "../lib/useSource";
import { PageState } from "./BoardPage";

/**
 * 3D 闭环：七个工位排成一个发光圆环，环上流动的每个粒子是一条真实用例，
 * 颜色取该基线最近一次运行的结论分布；第 07 步有一道回归弧线连回第 04 步。
 */

const R = 5;
const angleOf = (i: number) => Math.PI / 2 - (i / STEPS.length) * Math.PI * 2;
const posOf = (i: number) => new THREE.Vector3(Math.cos(angleOf(i)) * R, 0, Math.sin(angleOf(i)) * R);

export function LoopPage({ source }: { source: Source }) {
  const stats = useStats(source.baselineId);
  const [focus, setFocus] = useState<number | null>(null);

  const verdictColors = useMemo(() => {
    const total = stats.cases?.length ?? 0;
    const out: string[] = [];
    const counts = stats.latest?.counts;
    if (counts) {
      for (const [k, v] of Object.entries(counts)) for (let i = 0; i < v; i++) out.push(VERDICT_HEX[k]);
    }
    while (out.length < total) out.push("#38CFEB");
    return out.slice(0, Math.max(total, out.length));
  }, [stats.cases, stats.latest]);

  if (!source.baselineId) return <PageState source={source} />;
  const step = focus === null ? null : STEPS[focus];
  const counts = stats.latest?.counts;

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#f5f7fc]">
      <Canvas camera={{ position: [0, 7.5, 11], fov: 45 }} dpr={[1, 2]}>
        <color attach="background" args={["#f5f7fc"]} />
        <fog attach="fog" args={["#f5f7fc", 16, 34]} />
        <ambientLight intensity={0.3} />
        <Sparkles count={160} scale={[22, 6, 22]} size={3} speed={0.35} color="#7C5CFF" opacity={0.5} />
        <Sparkles count={120} scale={[22, 6, 22]} size={2.5} speed={0.3} color="#00A8D6" opacity={0.5} />
        <Ring />
        <Regression />
        <CaseParticles colors={verdictColors} />
        {STEPS.map((s, i) => (
          <Station key={s.no} index={i} active={focus === i} onSelect={() => setFocus(focus === i ? null : i)} />
        ))}
        <OrbitControls enablePan={false} minDistance={7} maxDistance={20} autoRotate={focus === null} autoRotateSpeed={0.5} maxPolarAngle={Math.PI / 2.1} />
        <EffectComposer>
          <Bloom intensity={0.55} luminanceThreshold={0.85} luminanceSmoothing={0.2} mipmapBlur />
        </EffectComposer>
      </Canvas>

      {/* HUD */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-6 top-24 max-w-sm">
          <p className="hud-label">closed loop · {source.baselineId}</p>
          <h1 className="mt-2 text-4xl font-semibold tracking-tight">需求闭环</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            环上每个光点是一条真实用例（{stats.cases?.length ?? "…"} 条），颜色是最近一次运行给出的结论。
            拖动旋转，滚轮缩放，点工位看说明。
          </p>
        </div>

        <div className="glass pointer-events-auto absolute bottom-6 left-6 rounded-2xl p-4">
          <p className="hud-label mb-3">verdicts · latest run</p>
          {counts ? (
            <ul className="grid grid-cols-3 gap-x-5 gap-y-2 text-sm">
              {(["PASS", "FAIL", "ERROR", "BLOCKED", "INCONCLUSIVE", "SKIPPED"] as const).map((k) => (
                <li key={k} className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full" style={{ background: VERDICT_HEX[k], boxShadow: `0 0 6px ${VERDICT_HEX[k]}` }} />
                  <span className="font-mono text-xs text-muted">{k}</span>
                  <span className="font-mono">{counts[k]}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">这条基线还没有执行记录，光点按用例显示为青色。</p>
          )}
        </div>

        <div className="pointer-events-auto absolute right-6 top-24 flex flex-col gap-2">
          {STEPS.map((s, i) => (
            <button
              key={s.no}
              type="button"
              onClick={() => setFocus(focus === i ? null : i)}
              aria-pressed={focus === i}
              className={`glass flex items-center gap-3 rounded-full px-4 py-2 text-left text-sm transition ${focus === i ? "!border-black/30" : ""}`}
            >
              <span className="font-mono text-xs" style={{ color: s.hex }}>{s.no}</span>
              {s.title}
            </button>
          ))}
        </div>

        {step && (
          <div
            className="glass pointer-events-auto absolute bottom-6 right-6 w-[min(26rem,90vw)] rounded-3xl p-6"
            style={{ boxShadow: `0 20px 60px -24px ${step.hex}` }}
          >
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-4xl font-semibold" style={{ color: step.hex }}>{step.no}</span>
              <span className="hud-label">{step.en}</span>
            </div>
            <h2 className="mt-2 text-2xl font-semibold">{step.title}</h2>
            <p className="mt-2 leading-relaxed text-ink/80">{step.text}</p>
            <p className="mt-4 text-sm text-muted">{step.who}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Ring() {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.z += dt * 0.05;
  });
  return (
    <group>
      <mesh rotation={[Math.PI / 2, 0, 0]} ref={ref}>
        <torusGeometry args={[R, 0.045, 16, 256]} />
        <meshBasicMaterial color="#F2622E" toneMapped={false} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[R, 0.6, 2, 128]} />
        <meshBasicMaterial color="#F2622E" transparent opacity={0.07} />
      </mesh>
    </group>
  );
}

function Regression() {
  const curve = useMemo(() => {
    const a = posOf(6);
    const b = posOf(3);
    const mid = a.clone().add(b).multiplyScalar(0.5).setY(2.6);
    return new THREE.QuadraticBezierCurve3(a, mid, b);
  }, []);
  const dot = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const t = (clock.elapsedTime * 0.25) % 1;
    dot.current?.position.copy(curve.getPoint(t));
  });
  return (
    <group>
      <mesh>
        <tubeGeometry args={[curve, 64, 0.02, 8, false]} />
        <meshBasicMaterial color="#F0437A" transparent opacity={0.7} toneMapped={false} />
      </mesh>
      <mesh ref={dot}>
        <sphereGeometry args={[0.09, 16, 16]} />
        <meshBasicMaterial color="#F0437A" toneMapped={false} />
      </mesh>
      <Html position={curve.getPoint(0.5).toArray()} center distanceFactor={12}>
        <span className="whitespace-nowrap font-mono text-[11px] text-[#F0437A]">REGRESSION · 07 → 04</span>
      </Html>
    </group>
  );
}

function CaseParticles({ colors }: { colors: string[] }) {
  const count = colors.length;
  const ref = useRef<THREE.InstancedMesh | null>(null);
  const seeds = useMemo(
    () => Array.from({ length: count }, (_, i) => ({ phase: i / Math.max(count, 1), speed: 0.025 + ((i * 37) % 11) / 900, wobble: ((i * 53) % 17) / 17 })),
    [count],
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = clock.elapsedTime;
    seeds.forEach((s, i) => {
      const a = (s.phase + t * s.speed) * Math.PI * 2;
      const r = R + Math.sin(t * 0.8 + s.wobble * 10) * 0.25;
      dummy.position.set(Math.cos(a) * r, Math.sin(t * 1.3 + s.wobble * 20) * 0.22, Math.sin(a) * r);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      key={count + colors.join("").length}
      ref={(m) => {
        ref.current = m;
        if (m) colors.forEach((c, i) => m.setColorAt(i, new THREE.Color(c)));
        if (m?.instanceColor) m.instanceColor.needsUpdate = true;
      }}
      args={[undefined, undefined, count]}
    >
      <sphereGeometry args={[0.055, 10, 10]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

function Station({ index, active, onSelect }: { index: number; active: boolean; onSelect: () => void }) {
  const s = STEPS[index];
  const p = posOf(index);
  const core = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  const [hover, setHover] = useState(false);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const k = active ? 1.5 : hover ? 1.25 : 1;
    core.current?.scale.setScalar(k * (1 + Math.sin(t * 2 + index) * 0.05));
    if (halo.current) {
      halo.current.rotation.y += 0.01;
      halo.current.rotation.x = Math.sin(t + index) * 0.4;
    }
  });
  return (
    <group position={p}>
      <mesh
        ref={core}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        onPointerOver={() => setHover(true)}
        onPointerOut={() => setHover(false)}
      >
        <icosahedronGeometry args={[0.32, 1]} />
        <meshBasicMaterial color={s.hex} toneMapped={false} />
      </mesh>
      <mesh ref={halo}>
        <torusGeometry args={[0.6, 0.012, 8, 64]} />
        <meshBasicMaterial color={s.hex} transparent opacity={active ? 0.9 : 0.4} toneMapped={false} />
      </mesh>
      <pointLight color={s.hex} intensity={2} distance={3} />
      <Html position={[0, 0.95, 0]} center distanceFactor={11} zIndexRange={[10, 0]}>
        <div className="pointer-events-none whitespace-nowrap text-center">
          <div className="font-mono text-[11px]" style={{ color: s.hex }}>{s.no} · {s.en}</div>
          <div className="text-[15px] font-semibold text-[#1b1d2a]">{s.title}</div>
        </div>
      </Html>
    </group>
  );
}
