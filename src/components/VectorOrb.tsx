import React, { useEffect, useRef } from 'react';
import { OrbState } from './WebpOrb';

interface VectorOrbProps {
  state: OrbState;
  audioLevel?: number;
  className?: string;
}

export const VectorOrb: React.FC<VectorOrbProps> = ({ state, audioLevel = 0, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointsRef = useRef<[number, number, number][]>([]);
  const audioLevelRef = useRef(audioLevel);

  useEffect(() => {
    audioLevelRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    fetch('/points.json')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data) && data.length === 420) {
          pointsRef.current = data;
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let animId: number;
    let startTime = performance.now();

    const resize = () => {
      canvas.width = canvas.clientWidth * window.devicePixelRatio;
      canvas.height = canvas.clientHeight * window.devicePixelRatio;
    };
    resize();
    window.addEventListener('resize', resize);

    const render = () => {
      if (document.hidden) {
        animId = requestAnimationFrame(render);
        return;
      }

      const now = performance.now();
      const time = (now - startTime) / 1000.0;

      const dpr = window.devicePixelRatio || 1;
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const centerX = width / 2;
      const centerY = height / 2;
      const R = Math.min(width, height) * 0.44;

      // Closed harmonic rotations (seamless at 60fps)
      let yaw = time * 0.8;
      let pitchDeg = 20.0;
      let rollDeg = 0.0;

      // State dynamic parameters:
      // idle: Sleeping
      // listening: Listening (voice ripples)
      // transcribing: Working (gyro precession & ring sweep)
      // response: Retrying (kinetic surge)
      // compute: Streaming (rotating dual counter-helical streams)
      let ringRelief = 0.0;
      let ringAlpha = 0.0;
      let ringY = 10.0;
      let voiceWave = 0.0;
      let retPulse = 0.0;
      let sleepBreath = 1.0;
      let sleepScale = 1.0;
      let streamT = time * 3.5;

      if (state === 'idle') {
        yaw = time * 0.25;
        sleepBreath = Math.sin(time * 1.5) * 0.5 + 0.5;
        sleepScale = 1.0 + (0.95 + 0.04 * sleepBreath - 1.0);
      } else if (state === 'listening') {
        yaw = time * 0.9;
        // acoustic voice ripples handled per point
      } else if (state === 'transcribing') {
        yaw = time * 1.35;
        const wPhase = (time % 2.0) / 2.0;
        ringY = 1.35 - 2.7 * wPhase;
        ringAlpha = Math.sin(wPhase * Math.PI);
        const gyro = time * 2.2;
        pitchDeg = 20.0 + 8.0 * Math.cos(gyro);
        rollDeg = 11.0 * Math.sin(gyro);
      } else if (state === 'response') {
        // Retrying state: kinetic surge pulsation
        const retPhase = (time % 2.4) / 2.4;
        retPulse = Math.pow(Math.sin(retPhase * Math.PI), 2.5);
        yaw = time * 1.5 + Math.sin(time * 2.618) * 0.45;
      } else if (state === 'compute') {
        // Streaming state: rotating dual counter-helical quantum streams
        yaw = time * 0.6;
        streamT = time * 4.2;
      }

      const pitch = (pitchDeg * Math.PI) / 180.0;
      const roll = (rollDeg * Math.PI) / 180.0;
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      const cosYaw = Math.cos(yaw);
      const sinYaw = Math.sin(yaw);

      const pList = pointsRef.current;
      const hasPts = pList.length === 420;
      const projected: { x: number; y: number; r: number; a: number; vz: number }[] = [];

      for (let i = 0; i < 420; i++) {
        const y0 = hasPts ? pList[i][1] : 1.0 - (2.0 * (i + 0.5)) / 420.0;
        const r0 = hasPts ? 0.0 : Math.sqrt(Math.max(0.001, 1.0 - y0 * y0));
        const th0 = hasPts ? 0.0 : i * 2.39996323;
        const px0 = hasPts ? pList[i][0] : r0 * Math.cos(th0);
        const pz0 = hasPts ? pList[i][2] : r0 * Math.sin(th0);

        const px1 = px0 * cosYaw + pz0 * sinYaw;
        const pz1 = -px0 * sinYaw + pz0 * cosYaw;

        const vy1 = y0 * cp - pz1 * sp;
        const vz1 = y0 * sp + pz1 * cp;

        const vx = rollDeg !== 0.0 ? px1 * cr - vy1 * sr : px1;
        const vy = rollDeg !== 0.0 ? px1 * sr + vy1 * cr : vy1;
        const vz = vz1;

        const d = (vz + 1.0) * 0.5;
        const frontMask = vz >= 0.0 ? 1.0 : Math.max(0.0, Math.min(1.0, (vz + 0.15) / 0.15));

        let glow = 0.0;
        ringRelief = 0.0;
        voiceWave = 0.0;

        if (state === 'idle') {
          glow = (Math.sin(i * 1.7 + time * 0.8) * 0.5 + 0.5) * 0.35 * sleepBreath;
        } else if (state === 'listening') {
          // Subtle, calm acoustic ripples - smooth harmonic undulation without noise
          const rawLvl = audioLevelRef.current || 0.0;
          // Noise gate: ignore room hiss below 0.04, then gently scale
          const gatedLvl = rawLvl > 0.04 ? Math.min(1.0, (rawLvl - 0.04) * 1.6) : 0.0;

          // Gentle voice ripple with slow, calm harmonics
          const voicePulse = Math.sin(time * 4.2) * 0.5 + 0.5;
          if (Math.abs(y0) < 0.26) {
            glow = (1.0 - Math.abs(y0) / 0.26) * (0.25 + 0.35 * voicePulse + 0.25 * gatedLvl) * frontMask;
          }
          if (Math.abs(y0) < 0.32) {
            // Calm, low spatial frequency (vx * 3.2) and slow time (time * 4.0)
            // Strictly bounded (max 0.055) so dots maintain orb geometry and never scatter
            const waveAmp = 0.02 + gatedLvl * 0.035;
            voiceWave = Math.sin(vx * 3.2 + time * 4.0) * waveAmp * (1.0 - Math.abs(y0) / 0.32);
          }
        } else if (state === 'transcribing') {
          const ringDist = Math.abs(vy * 0.866 + vz * 0.5 - ringY);
          if (ringDist < 0.28) {
            glow = (1.0 - ringDist / 0.28) * ringAlpha * (0.35 + 0.65 * frontMask);
            ringRelief = (1.0 - ringDist / 0.28) * 0.08 * ringAlpha;
          }
        } else if (state === 'response') {
          // Retrying: kinetic surge pulse
          glow = (0.15 + 0.85 * (Math.sin(d * Math.PI * 2 - time * 7.0) * 0.5 + 0.5)) * retPulse;
        } else if (state === 'compute') {
          // Streaming: dual counter-helical streams
          const streamH1 = Math.sin(y0 * 5.5 - streamT + px0 * 3.5 + pz0 * 3.5);
          const streamH2 = Math.sin(y0 * 5.5 - streamT - px0 * 3.5 - pz0 * 3.5);
          const v1 = streamH1 > 0.45 ? (streamH1 - 0.45) / 0.55 : 0.0;
          const v2 = streamH2 > 0.45 ? (streamH2 - 0.45) / 0.55 : 0.0;
          glow = Math.pow(Math.max(v1, v2), 1.6) * frontMask;
        }

        const baseVx = vx * (1.0 + ringRelief) * sleepScale;
        const baseVy = (vy + voiceWave) * (1.0 + ringRelief) * sleepScale;

        const px3D = centerX + baseVx * R;
        const py3D = centerY - baseVy * R;

        const baseDotR = 2.1;
        const restDotR = (0.55 + 0.85 * d) * baseDotR;
        const dotR = restDotR * (1.0 + 0.75 * glow);

        const restA = Math.max(0.20, Math.min(0.50, 0.20 + 0.30 * d));
        const normalA = Math.max(restA, Math.min(1.0, restA + 0.85 * glow));
        const sleepA = Math.max(0.10, Math.min(0.68, 0.14 + 0.22 * d + glow));
        const a = state === 'idle' ? sleepA : normalA;

        projected.push({ x: px3D, y: py3D, r: dotR, a, vz });
      }

      // Constellation lattice lines
      ctx.lineWidth = 0.7;
      for (let i = 0; i < 399; i++) {
        const j = i + 21;
        if (projected[i].vz > -0.12 && projected[j].vz > -0.12) {
          const lineA = Math.max(0.03, Math.min(0.18, 0.06 + 0.12 * ((projected[i].vz + projected[j].vz) * 0.5 + 0.12)));
          ctx.strokeStyle = `rgba(239, 68, 68, ${lineA})`;
          ctx.beginPath();
          ctx.moveTo(projected[i].x, projected[i].y);
          ctx.lineTo(projected[j].x, projected[j].y);
          ctx.stroke();
        }
      }

      // Render points in exact #ef4444 theme
      for (let i = 0; i < projected.length; i++) {
        const pt = projected[i];
        ctx.fillStyle = `rgba(239, 68, 68, ${pt.a})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, [state]);

  return <canvas ref={canvasRef} className={`w-full h-full block ${className}`} />;
};
