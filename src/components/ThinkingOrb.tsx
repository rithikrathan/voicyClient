import React, { useEffect, useRef } from 'react';

interface ThinkingOrbProps {
  stateIndex: number;
  className?: string;
}

export const ThinkingOrb: React.FC<ThinkingOrbProps> = ({ stateIndex, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointsRef = useRef<[number, number, number][]>([]);

  // Load points.json once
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

  const prevStateRef = useRef(stateIndex);
  const switchTimeRef = useRef(-100.0);

  // Trigger smooth transition whenever stateIndex changes
  useEffect(() => {
    if (stateIndex !== prevStateRef.current) {
      switchTimeRef.current = performance.now() / 1000.0;
    }
  }, [stateIndex]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let startTime = performance.now();
    let lastFrameTime = performance.now();

    const resize = () => {
      canvas.width = canvas.clientWidth * window.devicePixelRatio;
      canvas.height = canvas.clientHeight * window.devicePixelRatio;
    };
    resize();
    window.addEventListener('resize', resize);

    const render = () => {
      // Battery saving: Pause canvas drawing completely when app/tab is backgrounded
      if (document.hidden) {
        animId = requestAnimationFrame(render);
        return;
      }

      const now = performance.now();

      // Battery saving: Throttle to 30 FPS in Idle and Sleeping states (halves GPU/CPU draws)
      const isIdleOrSleeping = stateIndex === 0 || stateIndex === 14;
      const targetInterval = isIdleOrSleeping ? 1000 / 30 : 1000 / 60;
      if (now - lastFrameTime < targetInterval) {
        animId = requestAnimationFrame(render);
        return;
      }
      lastFrameTime = now;
      const time = (now - startTime) / 1000.0;

      const dpr = window.devicePixelRatio || 1;
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const centerX = width / 2;
      
      // DO NOT REMOVE: PREVIOUS OVERSIZED SPHERE CONFIG PRESERVED BELOW
      // const centerY = height / 2 + 76; // Shift down ~2cm (76px)
      // const R = Math.min(width, height) * 0.58; // Oversized dramatic scale
      // END PROTECTED PREVIOUS CONFIG

      // FITTED SPHERE CONFIG (cleanly contained without edge clipping)
      const centerY = height / 2 + 10;
      const R = Math.min(width, height) * 0.38;

      const curState = stateIndex;
      const curPrevState = prevStateRef.current;
      const switchTime = switchTimeRef.current;

      const transDuration = 0.95;
      const tSince = switchTime < 0.0 ? 999.0 : time - switchTime;
      const isTransitioning = tSince >= 0.0 && tSince < transDuration;
      const transProg = Math.min(1.0, Math.max(0.0, tSince / transDuration));
      const transEase = 0.5 - 0.5 * Math.cos(transProg * Math.PI);

      if (tSince >= transDuration && prevStateRef.current !== curState) {
        prevStateRef.current = curState;
      }

      // Smooth Cross-Fading Weight Generator
      const getW = (st: number) => {
        if (!isTransitioning || curState === curPrevState) {
          return curState === st ? 1.0 : 0.0;
        }
        if (curState === st) return transEase;
        if (curPrevState === st) return 1.0 - transEase;
        return 0.0;
      };

      // Subtle outer halo
      ctx.beginPath();
      ctx.arc(centerX, centerY, R * 1.08, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Drivers
      const hbPhase = (time % 1.5) / 1.5;
      const hb1 = hbPhase < 0.12 ? Math.sin((hbPhase / 0.12) * Math.PI) : 0.0;
      const hb2 = hbPhase >= 0.15 && hbPhase < 0.25 ? Math.sin(((hbPhase - 0.15) / 0.1) * Math.PI) * 0.55 : 0.0;
      const heartBeat = hb1 + hb2;
      const idleBreath = Math.sin(time * 1.3) * 0.5 + 0.5;

      const bPhase = (time % 4.8) / 4.8;
      const lids =
        bPhase < 0.84
          ? 1.25
          : bPhase < 0.9
          ? 1.25 * (1.0 - Math.sin(((bPhase - 0.84) / 0.06) * (Math.PI / 2)))
          : bPhase < 0.94
          ? 0.0
          : 1.25 * Math.sin(((bPhase - 0.94) / 0.06) * (Math.PI / 2));

      // State 1
      const s1Ang = time * 1.2;
      const s1Pitch = Math.sin(time * 0.55) * 0.75;
      const sp1x = Math.cos(s1Ang) * Math.cos(s1Pitch);
      const sp1y = Math.sin(s1Pitch);
      const sp1z = Math.sin(s1Ang) * Math.cos(s1Pitch);
      const s2Ang = -time * 1.05 + 2.4;
      const s2Pitch = Math.cos(time * 0.5) * 0.75;
      const sp2x = Math.cos(s2Ang) * Math.cos(s2Pitch);
      const sp2y = Math.sin(s2Pitch);
      const sp2z = Math.sin(s2Ang) * Math.cos(s2Pitch);

      // State 2
      const wPhase = (time % 2.0) / 2.0;
      const ringY = 1.35 - 2.7 * wPhase;
      const ringAlpha = Math.sin(wPhase * Math.PI);
      const gyro = time * 2.2;
      const pitchDeg = curState === 2 ? 20.0 + 8.0 * Math.cos(gyro) : 20.0;
      const rollDeg = curState === 2 ? 11.0 * Math.sin(gyro) : 0.0;

      // State 3
      const curX = Math.sin(time * 1.5) * 0.45;
      const curY = Math.cos(time * 1.2) * 0.4;
      const curZ = Math.sqrt(Math.max(0.1, 1.0 - curX * curX - curY * curY));

      // State 5
      const beamAng = (time * 2.4) % (Math.PI * 2);
      const beamDirX = Math.sin(beamAng);
      const beamDirZ = Math.cos(beamAng);

      // State 6
      const cPhase = (time % 3.0) / 3.0;
      const cSweepProgress = Math.min(1.0, cPhase / 0.55);
      const compSweep = -1.3 + 2.6 * cSweepProgress;
      const sweepAlpha = Math.sin(cSweepProgress * Math.PI);
      const compSqueeze =
        cPhase < 0.55
          ? 0.28 * Math.sin(cSweepProgress * (Math.PI / 2))
          : -0.12 * Math.sin(((cPhase - 0.55) / 0.45) * Math.PI) * Math.pow(1.0 - (cPhase - 0.55) / 0.45, 1.2);
      const compTwist = Math.sin(cPhase * Math.PI) * 0.35;

      // State 7
      const wT = time * 2.2;
      const w1x = Math.sin(wT) * 0.85;
      const w1y = Math.sin(wT * 2.0) * 0.42;
      const w1z = Math.cos(wT) * 0.85;

      // State 8
      const retPhase = (time % 2.4) / 2.4;
      const retPulse = Math.pow(Math.sin(retPhase * Math.PI), 2.5);
      const retYaw = time * 1.5 + Math.sin(time * 2.618) * 0.45;

      // State 9 Voice
      const voiceFreq = Math.sin(time * 14.0) * 0.7 + Math.sin(time * 26.0) * 0.3;

      // State 10 Planning
      const pRot = time * 1.3;
      const pCos = Math.cos(pRot);
      const pSin = Math.sin(pRot);

      // State 11
      const synthWave = Math.sin(time * 4.5) * 0.5 + 0.5;

      // State 12
      const streamT = time * 4.5;

      // State 13 Alert
      const aPh = (time % 1.2) / 1.2;
      const aF1 = aPh < 0.14 ? Math.sin((aPh / 0.14) * Math.PI) : 0.0;
      const aF2 = aPh >= 0.18 && aPh < 0.32 ? Math.sin(((aPh - 0.18) / 0.14) * Math.PI) * 0.8 : 0.0;
      const alertFlash = Math.max(aF1, aF2);

      // State 14 Sleeping
      const sleepBreath = Math.sin(time * 0.94) * 0.5 + 0.5;

      const getYawSpeed = (st: number) =>
        st === 8
          ? retYaw
          : st === 2
          ? time * 1.35
          : st === 1
          ? time * 0.9
          : st === 3
          ? time * 0.65
          : st === 4
          ? time * 0.4
          : st === 10
          ? time * 0.8
          : st === 12
          ? time * 0.4
          : st === 13
          ? time * 1.8
          : st === 14
          ? time * 0.15
          : time * 0.8;

      const curYawVal = getYawSpeed(curState);
      const prevYawVal = getYawSpeed(curPrevState);
      const yaw = isTransitioning ? prevYawVal + (curYawVal - prevYawVal) * transEase : curYawVal;

      const pitch = (pitchDeg * Math.PI) / 180.0;
      const roll = (rollDeg * Math.PI) / 180.0;
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      const cosYaw = Math.cos(yaw);
      const sinYaw = Math.sin(yaw);

      const w0 = getW(0);
      const w1 = getW(1);
      const w2 = getW(2);
      const w3 = getW(3);
      const w4 = getW(4);
      const w5 = getW(5);
      const w6 = getW(6);
      const w7 = getW(7);
      const w8 = getW(8);
      const w9 = getW(9);
      const w10 = getW(10);
      const w11 = getW(11);
      const w12 = getW(12);
      const w13 = getW(13);
      const w14 = getW(14);

      const pList = pointsRef.current;
      const hasPts = pList.length === 420;

      // Project all 420 points
      const projected: { x: number; y: number; r: number; a: number; vz: number }[] = [];

      for (let i = 0; i < 420; i++) {
        const y0 = hasPts ? pList[i][1] : 1.0 - (2.0 * (i + 0.5)) / 420.0;
        const r0 = hasPts ? 0.0 : Math.sqrt(Math.max(0.001, 1.0 - y0 * y0));
        const th0 = hasPts ? 0.0 : i * 2.39996323;
        const px0 = hasPts ? pList[i][0] : r0 * Math.cos(th0);
        const pz0 = hasPts ? pList[i][2] : r0 * Math.sin(th0);

        const px1 = px0 * cosYaw + pz0 * sinYaw;
        const pz1 = -px0 * sinYaw + pz0 * cosYaw;

        const twistEff = compTwist * w6;
        const px2 = w6 > 0.001 ? px1 * Math.cos(twistEff * y0) + pz1 * Math.sin(twistEff * y0) : px1;
        const pz2 = w6 > 0.001 ? -px1 * Math.sin(twistEff * y0) + pz1 * Math.cos(twistEff * y0) : pz1;

        const vy1 = y0 * cp - pz2 * sp;
        const vz1 = y0 * sp + pz2 * cp;

        const vx = rollDeg !== 0.0 ? px2 * cr - vy1 * sr : px2;
        const vy = rollDeg !== 0.0 ? px2 * sr + vy1 * cr : vy1;
        const vz = vz1;

        const d = (vz + 1.0) * 0.5;
        const frontMask = vz >= 0.0 ? 1.0 : Math.max(0.0, Math.min(1.0, (vz + 0.15) / 0.15));

        const lidsGlow = w0 > 0.001 && lids < 1.15 && Math.abs(Math.abs(vy) - lids) < 0.12 ? 1.0 * w0 : 0.0;
        const hbGlow = w0 > 0.001 ? heartBeat * 0.45 * frontMask * w0 : 0.0;
        const isShut = w0 > 0.5 && lids < 1.15 && Math.abs(vy) > lids;
        const hbScale = 1.0 + 0.05 * heartBeat * w0;
        const breathScale = 1.0 + 0.035 * (idleBreath - 0.5) * w0;

        const dotSp =
          w1 > 0.001
            ? Math.max(
                vx * sp1x + vy * sp1y + vz * sp1z,
                vx * sp2x + vy * sp2y + vz * sp2z
              )
            : 0.0;
        const spNorm = w1 > 0.001 ? Math.max(0.0, Math.min(1.0, (dotSp - 0.7) / 0.3)) : 0.0;
        const spGlow = w1 > 0.001 ? spNorm * spNorm * (3.0 - 2.0 * spNorm) * (0.35 + 0.65 * d) * w1 : 0.0;

        const ringDist = w2 > 0.001 ? Math.abs(vy * 0.866 + vz * 0.5 - ringY) : 10.0;
        const ringGlow =
          w2 > 0.001 && ringDist < 0.28
            ? (1.0 - ringDist / 0.28) * ringAlpha * (0.35 + 0.65 * frontMask) * w2
            : 0.0;
        const ringRelief = w2 > 0.001 && ringDist < 0.28 ? (1.0 - ringDist / 0.28) * 0.08 * ringAlpha * w2 : 0.0;

        const dotCur = w3 > 0.001 ? vx * curX + vy * curY + vz * curZ : 0.0;
        const searchGlow =
          w3 > 0.001
            ? (dotCur > 0.9 ? (dotCur - 0.9) / 0.1 : 0.0) * frontMask * w3
            : 0.0;

        const bgGlow = w4 > 0.001 ? (Math.sin(i * 3.7 + time * 2.0) > 0.6 ? 0.65 * frontMask * w4 : 0.0) : 0.0;

        const beamProj = w5 > 0.001 ? vx * beamDirX + vz * beamDirZ : 0.0;
        const usingGlow = w5 > 0.001 ? (beamProj > 0.72 ? ((beamProj - 0.72) / 0.28) * frontMask * w5 : 0.0) : 0.0;

        const compGlow =
          w6 > 0.001
            ? (Math.abs(vx - compSweep) < 0.3 ? (1.0 - Math.abs(vx - compSweep) / 0.3) * sweepAlpha * frontMask * w6 : 0.0)
            : 0.0;

        const dotTwin1 = w7 > 0.001 ? vx * w1x + vy * w1y + vz * w1z : 0.0;
        const waitGlow =
          w7 > 0.001
            ? (dotTwin1 > 0.8 ? ((dotTwin1 - 0.8) / 0.2) * (0.75 + 0.25 * Math.sin(time * 5.0)) : 0.0) * frontMask * w7
            : 0.0;

        const retryGlow =
          w8 > 0.001 ? (0.15 + 0.85 * (Math.sin(d * Math.PI * 2 - time * 7.0) * 0.5 + 0.5)) * retPulse * w8 : 0.0;

        const voiceGlow =
          w9 > 0.001
            ? (Math.abs(y0) < 0.28 ? (1.0 - Math.abs(y0) / 0.28) * (0.45 + 0.55 * Math.abs(voiceFreq)) * frontMask * w9 : 0.0)
            : 0.0;
        const voiceWave =
          w9 > 0.001 && Math.abs(y0) < 0.35
            ? Math.sin(vx * 9.0 + time * 16.0) * 0.1 * (1.0 - Math.abs(y0) / 0.35) * w9
            : 0.0;

        const m1 = w10 > 0.001 ? Math.abs(vy) : 1.0;
        const m2 = w10 > 0.001 ? Math.abs(vx * pCos + vz * pSin) : 1.0;
        const m3 = w10 > 0.001 ? Math.abs(-vx * pSin + vz * pCos) : 1.0;
        const planGlow =
          w10 > 0.001
            ? Math.min(
                1.0,
                (m1 < 0.16 ? (1.0 - m1 / 0.16) * 0.65 : 0.0) +
                  (m2 < 0.16 ? (1.0 - m2 / 0.16) * 0.65 : 0.0) +
                  (m3 < 0.16 ? (1.0 - m3 / 0.16) * 0.65 : 0.0)
              ) *
              (0.4 + 0.6 * frontMask) *
              w10
            : 0.0;

        const synthGlow =
          w11 > 0.001
            ? Math.pow(Math.max(0.0, Math.sin(y0 * 7.5 - time * 5.5 + vx * 3.5)), 2.0) *
              (0.3 + 0.7 * synthWave) *
              frontMask *
              w11
            : 0.0;

        const streamH1 = w12 > 0.001 ? Math.sin(y0 * 5.5 - streamT + px0 * 3.5 + pz0 * 3.5) : 0.0;
        const streamGlow =
          w12 > 0.001
            ? Math.pow(Math.max(0.0, streamH1 > 0.45 ? (streamH1 - 0.45) / 0.55 : 0.0), 1.6) * frontMask * w12
            : 0.0;

        const alertGlow = w13 > 0.001 ? (0.25 + 0.75 * alertFlash) * (0.35 + 0.65 * d) * w13 : 0.0;
        const alertExp = w13 > 0.001 ? alertFlash * 0.06 * w13 : 0.0;

        const sleepGlow = w14 > 0.001 ? (Math.sin(i * 1.7 + time * 0.5) * 0.5 + 0.5) * 0.35 * sleepBreath * w14 : 0.0;
        const sleepScale = 1.0 + (0.95 + 0.04 * sleepBreath - 1.0) * w14;

        const glow =
          lidsGlow +
          hbGlow +
          spGlow +
          ringGlow +
          searchGlow +
          bgGlow +
          usingGlow +
          compGlow +
          waitGlow +
          retryGlow +
          voiceGlow +
          planGlow +
          synthGlow +
          streamGlow +
          alertGlow +
          sleepGlow;

        const squeezeEff = compSqueeze * w6;
        const baseVx = vx * (1.0 + ringRelief) * hbScale * breathScale * (1.0 + alertExp) * sleepScale;
        const baseVy = (vy + voiceWave) * (1.0 + ringRelief) * hbScale * breathScale * (1.0 + alertExp) * sleepScale;
        const finalVx = w6 > 0.001 && vx < compSweep ? baseVx * (1.0 - squeezeEff) : baseVx;
        const finalVy = w6 > 0.001 && vx < compSweep ? baseVy * (1.0 - squeezeEff) : baseVy;

        const normSq = finalVx * finalVx + finalVy * finalVy;
        const scaleContain = normSq > 1.166 ? 1.08 / Math.sqrt(normSq) : 1.0;

        const px3D = centerX + finalVx * scaleContain * R;
        const py3D = centerY - finalVy * scaleContain * R;

        const baseDotR = 1.95;
        const restDotR = (0.55 + 0.85 * d) * baseDotR;
        const dotR = isShut ? restDotR * 0.5 : restDotR * (1.0 + 0.7 * glow);
        const restA = Math.max(0.2, Math.min(0.5, 0.2 + 0.3 * d));
        const normalA = isShut ? 0.08 : Math.max(restA, Math.min(1.0, restA + 0.85 * glow));
        const sleepA = Math.max(0.1, Math.min(0.68, 0.14 + 0.22 * d + glow));
        const a = normalA + (sleepA - normalA) * w14;

        projected.push({ x: px3D, y: py3D, r: dotR, a, vz });
      }

      // Constellation lattice lines
      ctx.lineWidth = 0.6;
      for (let i = 0; i < 399; i++) {
        const j = i + 21;
        if (projected[i].vz > -0.12 && projected[j].vz > -0.12) {
          const lineAlpha = Math.max(0.03, Math.min(0.18, 0.06 + 0.12 * ((projected[i].vz + projected[j].vz) * 0.5 + 0.12)));
          ctx.strokeStyle = `rgba(239, 68, 68, ${lineAlpha})`;
          ctx.beginPath();
          ctx.moveTo(projected[i].x, projected[i].y);
          ctx.lineTo(projected[j].x, projected[j].y);
          ctx.stroke();
        }
      }

      // Render 3D Dots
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
  }, [stateIndex]);

  return <canvas ref={canvasRef} className={`w-full h-full block ${className}`} />;
};
