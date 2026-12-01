import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, Easing, Img, interpolate, OffthreadVideo, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { loadFont } from "@remotion/google-fonts/Inter";
import { chapters, clicks, cursorAt, focuses, timeline } from "./timeline";

const { fontFamily } = loadFont("normal", { weights: ["400", "500", "600", "700"], subsets: ["latin"] });

export const FPS = 30;
const INTRO_FRAMES = 100;
const MAIN_START = INTRO_FRAMES - 22;
const OUTRO_FRAMES = 120;
const OUTRO_OVERLAP = 30;
const REC_FRAMES = Math.ceil(timeline.duration * FPS);
const OUTRO_START = MAIN_START + REC_FRAMES - OUTRO_OVERLAP;
export const TOTAL_FRAMES = OUTRO_START + OUTRO_FRAMES;

const W = 1920;
const H = 1080;
const VIEW = timeline.viewport;
const CONTENT_W = 1600;
const CONTENT_H = (CONTENT_W * VIEW.height) / VIEW.width;
const BAR = 40;
const WIN_X = (W - CONTENT_W) / 2;
const WIN_Y = (H - CONTENT_H - BAR) / 2;
const K = CONTENT_W / VIEW.width;

const ACCENT = "#7c9dff";
const GREEN = "#4ade80";
const AMBER = "#facc15";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const camEase = Easing.bezier(0.65, 0, 0.35, 1);
const FOCUS_SECONDS = 1.1;
const CAPTION_SECONDS = 4.6;

type Cam = { x: number; y: number; z: number };
const BASE_CAM: Cam = { x: VIEW.width / 2, y: VIEW.height / 2, z: 1 };
const lerpCam = (a: Cam, b: Cam, p: number): Cam => ({ x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, z: a.z + (b.z - a.z) * p });
const segment = (i: number, t: number, from: Cam): Cam => {
  const f = focuses[i];
  return lerpCam(from, { x: f.x, y: f.y, z: f.zoom }, camEase(clamp01((t - f.t) / FOCUS_SECONDS)));
};
const segmentStarts: Cam[] = [];
focuses.forEach((f, i) => {
  segmentStarts[i] = i === 0 ? BASE_CAM : segment(i - 1, f.t, segmentStarts[i - 1]);
});
const cameraAt = (t: number): Cam => {
  let i = -1;
  while (i + 1 < focuses.length && focuses[i + 1].t <= t) i++;
  return i < 0 ? BASE_CAM : segment(i, t, segmentStarts[i]);
};

const cameraTransform = (cam: Cam): string => {
  const px = WIN_X + cam.x * K;
  const py = WIN_Y + BAR + cam.y * K;
  const z = cam.z;
  const fit = (target: number, c: number, lo: number, hi: number, frame: number) => {
    const ideal = -z * (target - c);
    const min = frame - (c + z * (hi - c));
    const max = -(c + z * (lo - c));
    if (min > max) return 0;
    return Math.min(max, Math.max(min, ideal));
  };
  const tx = fit(px, W / 2, WIN_X, WIN_X + CONTENT_W, W);
  const ty = fit(py, H / 2, WIN_Y, WIN_Y + BAR + CONTENT_H, H);
  return `translate(${tx}px, ${ty}px) scale(${z})`;
};

const Background = () => {
  const frame = useCurrentFrame();
  const drift = Math.sin(frame / 140) * 60;
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(900px 700px at ${18 + drift / 20}% ${12 + drift / 30}%, rgba(124,157,255,0.20), transparent 70%),
          radial-gradient(800px 650px at ${85 - drift / 25}% ${90 - drift / 40}%, rgba(74,222,128,0.12), transparent 70%),
          radial-gradient(600px 500px at 70% 15%, rgba(250,204,21,0.06), transparent 70%),
          #0a0b0f`,
      }}
    />
  );
};

const FadeUp = ({ delay, children, style }: { delay: number; children: ReactNode; style?: CSSProperties }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: frame - delay, fps, config: { damping: 200 }, durationInFrames: 24 });
  return <div style={{ opacity: p, transform: `translateY(${(1 - p) * 26}px)`, filter: `blur(${(1 - p) * 6}px)`, ...style }}>{children}</div>;
};

const Brand = ({ size }: { size: number }) => (
  <div style={{ display: "flex", alignItems: "center", gap: size * 0.32 }}>
    <Img src={staticFile("icon.png")} style={{ width: size, height: size, borderRadius: size * 0.22, boxShadow: "0 18px 50px rgba(0,0,0,0.5)" }} />
    <div style={{ fontSize: size * 0.62, fontWeight: 700, letterSpacing: "-0.03em", color: "white" }}>Expense Tracker</div>
  </div>
);

const Intro = () => {
  const frame = useCurrentFrame();
  const out = interpolate(frame, [INTRO_FRAMES - 34, INTRO_FRAMES - 12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.in(Easing.cubic) });
  const words = "December 1st. Let's see where November went.".split(" ");
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: 1 - out, transform: `translateY(${-out * 60}px) scale(${1 - out * 0.04})`, filter: `blur(${out * 10}px)` }}>
      <FadeUp delay={4}>
        <Brand size={96} />
      </FadeUp>
      <div style={{ display: "flex", gap: 14, marginTop: 34, fontSize: 40, fontWeight: 500, color: "rgba(255,255,255,0.72)" }}>
        {words.map((w, i) => (
          <FadeUp key={i} delay={22 + i * 4}>
            <span style={{ color: w === "November" ? GREEN : undefined }}>{w}</span>
          </FadeUp>
        ))}
      </div>
    </AbsoluteFill>
  );
};

const Cursor = ({ t }: { t: number }) => {
  const { x, y } = cursorAt(t);
  let press = 0;
  for (const c of clicks) {
    const d = t - c.t;
    if (d > -0.1 && d < 0.2) press = Math.max(press, d < 0 ? 1 + d / 0.1 : 1 - d / 0.2);
  }
  const scale = 1 - press * 0.2;
  return (
    <svg
      width={34}
      height={34}
      viewBox="0 0 24 24"
      style={{ position: "absolute", left: x * K - 7, top: y * K - 4, transform: `scale(${scale})`, transformOrigin: "7px 4px", filter: "drop-shadow(0 3px 6px rgba(0,0,0,0.45))" }}
    >
      <path d="M5.5 3.2v16.6l4.4-4.2 2.9 6.6 2.9-1.3-2.9-6.5h6.1z" fill="white" stroke="#111" strokeWidth={1.3} strokeLinejoin="round" />
    </svg>
  );
};

const Ripples = ({ t }: { t: number }) => (
  <>
    {clicks.map((c, i) => {
      const p = (t - c.t) / 0.6;
      if (p < 0 || p > 1) return null;
      const e = Easing.out(Easing.cubic)(p);
      const r = 8 + e * 36;
      return (
        <div
          key={i}
          style={{
            position: "absolute",
            left: c.x * K - r,
            top: c.y * K - r,
            width: r * 2,
            height: r * 2,
            borderRadius: "50%",
            border: `3px solid ${ACCENT}`,
            background: "rgba(124,157,255,0.18)",
            opacity: (1 - p) * 0.9,
          }}
        />
      );
    })}
  </>
);

const AppWindow = ({ t, children }: { t: number; children: ReactNode }) => (
  <div
    style={{
      position: "absolute",
      left: WIN_X,
      top: WIN_Y,
      width: CONTENT_W,
      height: CONTENT_H + BAR,
      borderRadius: 18,
      overflow: "hidden",
      background: "#121212",
      boxShadow: "0 0 0 1px rgba(255,255,255,0.09), 0 40px 120px rgba(0,0,0,0.65), 0 10px 30px rgba(0,0,0,0.4)",
    }}
  >
    <div style={{ height: BAR, display: "flex", alignItems: "center", gap: 8, padding: "0 16px", background: "#1b1b1d", borderBottom: "1px solid rgba(255,255,255,0.06)", position: "relative" }}>
      {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
        <div key={c} style={{ width: 12, height: 12, borderRadius: 6, background: c }} />
      ))}
      <div style={{ position: "absolute", left: 0, right: 0, textAlign: "center", fontSize: 14, fontWeight: 500, color: "rgba(255,255,255,0.5)" }}>Expense Tracker</div>
    </div>
    <div style={{ position: "relative", width: CONTENT_W, height: CONTENT_H }}>
      {children}
      <Ripples t={t} />
      <Cursor t={t} />
    </div>
  </div>
);

const Caption = ({ t }: { t: number }) => {
  const { fps } = useVideoConfig();
  const index = chapters.findLastIndex((c) => c.t <= t);
  if (index < 0) return null;
  const chapter = chapters[index];
  const next = index + 1 < chapters.length ? chapters[index + 1].t - 0.2 : timeline.duration - 0.6;
  const end = Math.min(next, chapter.t + CAPTION_SECONDS);
  const enter = spring({ frame: (t - chapter.t - 0.15) * fps, fps, config: { damping: 18, mass: 0.7 } });
  const exit = clamp01((t - (end - 0.3)) / 0.3);
  const visible = enter * (1 - exit);
  if (visible <= 0) return null;
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 54, pointerEvents: "none" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 22,
          padding: "20px 34px 20px 22px",
          borderRadius: 22,
          background: "rgba(14,16,22,0.82)",
          backdropFilter: "blur(18px)",
          boxShadow: "0 0 0 1px rgba(255,255,255,0.1), 0 24px 60px rgba(0,0,0,0.55)",
          opacity: visible,
          transform: `translateY(${(1 - enter) * 40 + exit * 16}px) scale(${0.96 + enter * 0.04})`,
        }}
      >
        <div style={{ width: 52, height: 52, borderRadius: 14, background: "rgba(124,157,255,0.16)", color: ACCENT, display: "grid", placeItems: "center", fontSize: 22, fontWeight: 700 }}>
          {index + 1}
        </div>
        <div>
          <div style={{ fontSize: 32, fontWeight: 650, color: "white", letterSpacing: "-0.02em" }}>{chapter.title}</div>
          <div style={{ fontSize: 21, color: "rgba(255,255,255,0.66)", marginTop: 4 }}>{chapter.subtitle}</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Main = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const enter = spring({ frame, fps, config: { damping: 22, mass: 0.9 } });
  const exit = interpolate(frame, [REC_FRAMES - OUTRO_OVERLAP, REC_FRAMES], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
  const cam = cameraAt(t);
  return (
    <AbsoluteFill
      style={{
        opacity: Math.min(enter * 1.4, 1) * (1 - exit),
        transform: `translateY(${(1 - enter) * 120 + exit * -30}px) scale(${0.88 + enter * 0.12 - exit * 0.06})`,
        filter: exit > 0 ? `blur(${exit * 12}px)` : undefined,
      }}
    >
      <AbsoluteFill style={{ transform: cameraTransform(cam), transformOrigin: `${W / 2}px ${H / 2}px` }}>
        <AppWindow t={t}>
          <OffthreadVideo src={staticFile("recording.mp4")} muted style={{ width: CONTENT_W, height: CONTENT_H, display: "block" }} />
        </AppWindow>
      </AbsoluteFill>
      <Caption t={t} />
    </AbsoluteFill>
  );
};

const Outro = () => {
  const frame = useCurrentFrame();
  const features = [
    { label: "Budgets", color: AMBER },
    { label: "Forecasts", color: ACCENT },
    { label: "Insights", color: GREEN },
  ];
  const fade = interpolate(frame, [OUTRO_FRAMES - 14, OUTRO_FRAMES], [1, 0], { extrapolateLeft: "clamp" });
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: fade }}>
      <FadeUp delay={OUTRO_OVERLAP - 6}>
        <Brand size={110} />
      </FadeUp>
      <div style={{ display: "flex", gap: 16, marginTop: 40 }}>
        {features.map((f, i) => (
          <FadeUp key={f.label} delay={OUTRO_OVERLAP + 6 + i * 6}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 24px", borderRadius: 999, background: "rgba(255,255,255,0.06)", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)", fontSize: 28, fontWeight: 500, color: "white" }}>
              <span style={{ width: 12, height: 12, borderRadius: 6, background: f.color }} />
              {f.label}
            </div>
          </FadeUp>
        ))}
      </div>
      <FadeUp delay={OUTRO_OVERLAP + 30} style={{ marginTop: 34, fontSize: 26, color: "rgba(255,255,255,0.6)" }}>
        Your money, understood. Your data stays yours.
      </FadeUp>
    </AbsoluteFill>
  );
};

export const DemoVideo = () => (
  <AbsoluteFill style={{ fontFamily, backgroundColor: "#0a0b0f" }}>
    <Background />
    <Sequence durationInFrames={INTRO_FRAMES} name="Intro">
      <Intro />
    </Sequence>
    <Sequence from={MAIN_START} durationInFrames={REC_FRAMES} name="App walkthrough">
      <Main />
    </Sequence>
    <Sequence from={OUTRO_START} durationInFrames={OUTRO_FRAMES} name="Outro">
      <Outro />
    </Sequence>
  </AbsoluteFill>
);
