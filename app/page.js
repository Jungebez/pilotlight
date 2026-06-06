"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";

function useMic(setValue) {
  const recogRef = useRef(null);
  const [listening, setListening] = useState(false);
  const toggle = useCallback(() => {
    if (listening) { recogRef.current?.stop(); return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { alert("Speech recognition isn't supported in this browser. Try Chrome."); return; }
    const r = new SR();
    r.continuous = true;
    r.interimResults = false;
    r.lang = "en-US";
    r.onresult = (e) => {
      const t = Array.from(e.results).map(res => res[0].transcript).join(" ");
      setValue(prev => prev ? prev + " " + t : t);
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recogRef.current = r;
    r.start();
    setListening(true);
  }, [listening, setValue]);
  return { listening, toggle };
}

function MicButton({ listening, toggle }) {
  return (
    <button className="btn" onClick={toggle} title={listening ? "Stop recording" : "Speak"} style={{ background: listening ? C.flame : "#241c14", border:`1px solid ${listening ? C.flame : "#3a2f24"}`, borderRadius:20, padding:"5px 11px", fontSize:17, lineHeight:1, color: listening ? C.ink : C.dim, flexShrink:0 }}>
      {listening ? "⏹" : "🎙"}
    </button>
  );
}


const DOMAINS = [
  { id: "it", label: "IT / Networking", hint: "router, printer, POS, backup, email" },
  { id: "av", label: "Audio / AV Setup", hint: "pedalboard, PA, mixer, interface, monitors" },
  { id: "home", label: "Home Repair", hint: "leak, breaker, appliance, HVAC, dishwasher" },
  { id: "equip", label: "Equipment / Field", hint: "machinery, procedures, diagnostics" },
  { id: "other", label: "Something else", hint: "" },
];

const C = {
  ink: "#1a1410", paper: "#f4ede2", flame: "#e8622c", ember: "#f5a623",
  glow: "#fff4dc", ok: "#3f7d54", caution: "#c9871f", stop: "#b3382c", dim: "#8a7d6b",
};

export default function Page() {
  useEffect(() => {
    const el = document.createElement("style");
    el.textContent = `
      *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
      .disp{font-family:'Bricolage Grotesque',sans-serif}
      .body{font-family:'Newsreader',Georgia,serif}
      @keyframes flicker{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.78;transform:scale(.96)}}
      @keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}
      .rise{animation:rise .5s cubic-bezier(.2,.7,.2,1) both}
      .flame-dot{animation:flicker 2.2s ease-in-out infinite}
      .hero-heading{font-size:20px}
      @media(min-width:360px){.hero-heading{font-size:22px}}
      @media(min-width:480px){.hero-heading{font-size:28px}}
      .btn{cursor:pointer;border:none;transition:transform .12s ease,filter .12s ease}
      .btn:active{transform:scale(.97)}.btn:hover{filter:brightness(1.07)}
      textarea,input{font-family:'Newsreader',serif}
    `;
    document.head.appendChild(el);
    return () => document.head.removeChild(el);
  }, []);

  const [phase, setPhase] = useState("intro");
  const [domain, setDomain] = useState("other");
  const [goal, setGoal] = useState("");

  const [history, setHistory] = useState([]);
  const [current, setCurrent] = useState(null);
  const [userReport, setUserReport] = useState("");
  const [selectedBranch, setSelectedBranch] = useState(null);
  const [loading, setLoading] = useState(false);
  const [stepNum, setStepNum] = useState(0);
  const [error, setError] = useState("");
  const [timeEstimate, setTimeEstimate] = useState("");
  const [recap, setRecap] = useState("");
  const [recapLoading, setRecapLoading] = useState(false);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [camOn, setCamOn] = useState(false);
  const [snapshot, setSnapshot] = useState(null);

  const startCam = useCallback(async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      streamRef.current = s;
      setCamOn(true);
    } catch (e) {
      setError("Camera unavailable (" + e.name + "). You can still describe what you see in words.");
    }
  }, []);

  useEffect(() => {
    if (camOn && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [camOn]);

  const stopCam = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    setCamOn(false);
  }, []);

  const capture = useCallback(() => {
    const v = videoRef.current;
    if (!v) return null;
    const cv = document.createElement("canvas");
    cv.width = v.videoWidth || 640;
    cv.height = v.videoHeight || 480;
    cv.getContext("2d").drawImage(v, 0, 0, cv.width, cv.height);
    const data = cv.toDataURL("image/jpeg", 0.7).split(",")[1];
    setSnapshot("data:image/jpeg;base64," + data);
    return data;
  }, []);

  useEffect(() => () => stopCam(), [stopCam]);

  const speak = useCallback((text) => {
    if (!text || typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.98;
    window.speechSynthesis.speak(u);
  }, []);

  const callGuide = useCallback(async (newHistory, imageB64) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/guide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: newHistory, imageB64 }),
      });
      const data = await res.json();
      if (data.error) { setError(data.error); return; }
      setCurrent(data.parsed);
      setSelectedBranch(null);
      if (data.parsed.timeEstimate) setTimeEstimate(data.parsed.timeEstimate);
      const updatedHistory = [...newHistory, { role: "assistant", content: data.raw }];
      setHistory(updatedHistory);
      setStepNum((n) => n + 1);
      speak(data.parsed.safety === "stop" ? "Stop. " + data.parsed.safetyNote : data.parsed.speak);
      if (data.parsed.done) {
        setRecapLoading(true);
        fetch("/api/guide", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: updatedHistory, recap: true }) })
          .then(r => r.json()).then(d => { if (d.summary) setRecap(d.summary); }).finally(() => setRecapLoading(false));
      }
    } catch (e) {
      setError("Could not reach the guidance engine. Check connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [speak]);

  const begin = useCallback((imageB64) => {
    const intro = `TASK BRIEF
Goal: ${goal}

Begin the loop. Give the first single step or the first clarifying observation request.`;
    const h = [{ role: "user", content: intro }];
    setHistory(h);
    setPhase("active");
    callGuide(h, imageB64 || null);
  }, [domain, goal, callGuide]);

  const sendStuck = useCallback(() => {
    const h = [...history, { role: "user", content: "[STUCK] I don't understand this step. Please rephrase it more simply." }];
    setHistory(h);
    callGuide(h, null);
  }, [history, callGuide]);

  const submitReport = useCallback((branchOverride) => {
    const branch = branchOverride ?? selectedBranch;
    if (!branch && !userReport.trim() && !snapshot) return;
    if (branch?.startsWith("I'm stuck")) {
      setSelectedBranch(null);
      const h = [...history, { role: "user", content: "[STUCK] I don't understand this step. Please rephrase it more simply." }];
      setHistory(h);
      callGuide(h, null);
      return;
    }
    let img = null;
    if (camOn) img = capture();
    const detail = userReport.trim();
    const text = branch
      ? (detail ? `[${branch}] ${detail}` : `[${branch}]`)
      : (detail || "(showing you the current state — see image)");
    const h = [...history, { role: "user", content: text }];
    setHistory(h);
    setUserReport("");
    setSelectedBranch(null);
    callGuide(h, img);
    setSnapshot(null);
  }, [selectedBranch, userReport, snapshot, camOn, capture, history, callGuide]);

  return (
    <div style={{ minHeight: "100vh", background: C.ink, color: C.paper }}>
      <div style={{ maxWidth: 560, margin: "0 auto", padding: "0 18px 60px" }}>
        <header style={{ display: "flex", alignItems: "center", gap: 12, padding: "26px 0 18px" }}>
          {phase === "setup" && (
            <button className="btn" onClick={() => setPhase("intro")} style={{ background: "none", color: C.dim, fontSize: 22, padding: "0 4px", marginRight: -4, lineHeight: 1 }}>←</button>
          )}
          {phase === "active" && (
            <button className="btn" onClick={() => { if (window.confirm("Go back to setup? This will end the current session.")) { stopCam(); setPhase("setup"); setCurrent(null); setHistory([]); setStepNum(0); setError(""); setTimeEstimate(""); setRecap(""); } }} style={{ background: "none", color: C.dim, fontSize: 22, padding: "0 4px", marginRight: -4, lineHeight: 1 }}>←</button>
          )}
          <PilotLightSVG size={28} center={false} />
          <div>
            <div className="disp" style={{ fontSize: 26, fontWeight: 800, letterSpacing: -0.5 }}>
              <span style={{ background:"linear-gradient(135deg, #ffffff 0%, #7ab8f5 60%, #4488cc 100%)", WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent" }}>Pilot</span><span style={{ background:`linear-gradient(135deg, ${C.ember} 0%, ${C.flame} 60%, #7a2410 100%)`, WebkitBackgroundClip:"text", WebkitTextFillColor:"transparent" }}>Light</span>
            </div>
            <div className="body" style={{ fontSize: 13, color: C.dim, fontStyle: "italic" }}>stay with me while I do the thing</div>
          </div>
        </header>

        {phase === "intro" && <Intro onStart={() => setPhase("setup")} />}
        {phase === "setup" && (
          <Setup {...{ goal, setGoal, camOn, startCam, stopCam, videoRef, capture }} onBegin={begin} />
        )}
        {phase === "active" && (
          <Active {...{ current, loading, stepNum, error, camOn, startCam, stopCam, videoRef, snapshot, userReport, setUserReport, selectedBranch, setSelectedBranch, submitReport, speak, timeEstimate, recap, recapLoading }} />
        )}
        <footer style={{ textAlign:"center", padding:"32px 0 8px" }}>
          <span className="body" style={{ fontSize:11, color:"#4a3f34" }}>© {new Date().getFullYear()} Zeb Jungeberg. All rights reserved.</span>
        </footer>
      </div>
    </div>
  );
}

function Flame() {
  return (
    <div className="flame-dot" style={{ width: 38, height: 38, borderRadius: "50%",
      background: `radial-gradient(circle at 50% 60%, ${C.ember}, ${C.flame} 55%, #7a2410 100%)`,
      boxShadow: `0 0 26px ${C.flame}88, 0 0 60px ${C.flame}33`, flexShrink: 0 }} />
  );
}

function PilotLightSVG({ size = 80, center = true }) {
  const h = size * 1.375;
  return (
    <svg viewBox="0 0 80 110" width={size} height={h} style={{ display:"block", margin: center ? `0 auto 28px` : undefined, flexShrink:0, filter:`drop-shadow(0 0 ${size*0.22}px ${C.flame}99) drop-shadow(0 0 ${size*0.5}px ${C.flame}33)` }}>
      <defs>
        <radialGradient id="flameGrad" cx="50%" cy="80%" r="60%">
          <stop offset="0%" stopColor="#fff4dc" />
          <stop offset="30%" stopColor="#f5a623" />
          <stop offset="70%" stopColor="#e8622c" />
          <stop offset="100%" stopColor="#7a2410" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="coreGrad" cx="50%" cy="90%" r="50%">
          <stop offset="0%" stopColor="#e8f4ff" />
          <stop offset="60%" stopColor="#7ab8f5" />
          <stop offset="100%" stopColor="#4488cc" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* burner port */}
      <rect x="28" y="88" width="24" height="10" rx="5" fill="#3a2f24" />
      <rect x="32" y="84" width="16" height="6" rx="3" fill="#2a1f14" />
      {/* outer flame */}
      <path d="M40 10 C28 30, 14 45, 16 65 C16 80, 27 90, 40 90 C53 90, 64 80, 64 65 C66 45, 52 30, 40 10Z"
        fill="url(#flameGrad)" className="flame-dot" />
      {/* inner blue core — the pilot light itself */}
      <path d="M40 52 C35 60, 33 68, 36 76 C37.5 80, 42.5 80, 44 76 C47 68, 45 60, 40 52Z"
        fill="url(#coreGrad)" opacity="0.9" />
    </svg>
  );
}

function Intro({ onStart }) {
  return (
    <div className="rise">
      <PilotLightSVG />
      <h1 className="disp hero-heading" style={{ lineHeight: 1.1, fontWeight: 800, margin: "0 0 14px", letterSpacing: -0.5 }}>
        Don't know where to start?<br /><span style={{ color: C.ember }}>I'll figure it out with you.</span>
      </h1>
      <p className="body" style={{ fontSize: 17, lineHeight: 1.55, color: "#c7bba7", margin: "0 0 28px" }}>
        New to something. Something broke. Not sure how it works. Whatever it is — tell me, and I'll walk you through it step by step until you're done.
      </p>
      <button className="btn disp" onClick={onStart} style={{ width:"100%", padding:16, fontSize:17, fontWeight:700,
        color:C.ink, background:`linear-gradient(100deg,${C.ember},${C.flame})`, borderRadius:14, boxShadow:`0 8px 30px ${C.flame}44` }}>
        Let's go →
      </button>
      <p className="body" style={{ fontSize:12, color:C.dim, marginTop:14, textAlign:"center" }}>
        Not a replacement for 911, a doctor, or a licensed professional.
      </p>
    </div>
  );
}

const GOAL_EXAMPLES = [
  "My router keeps dropping the connection and nothing I try works…",
  "I want to set up my new TV but don't know where to start…",
  "The bathroom faucet is dripping and I want to fix it myself…",
  "I need to back up my phone but have never done it before…",
  "My printer won't connect and I've already restarted it twice…",
  "I want to install a ceiling fan but I'm not sure about the wiring…",
  "My dishwasher stopped mid-cycle and won't drain…",
  "I need to set up a new work laptop from scratch…",
];

function Setup({ goal, setGoal, camOn, startCam, stopCam, videoRef, capture, onBegin }) {
  const ready = goal.trim();
  const goalMic = useMic(setGoal);
  const [placeholderIdx, setPlaceholderIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setPlaceholderIdx(i => (i + 1) % GOAL_EXAMPLES.length), 3000);
    return () => clearInterval(id);
  }, []);

  const actionBtn = (active) => ({
    flex:1, padding:"10px 0", fontSize:14, fontWeight:700, borderRadius:9,
    background: active ? C.flame+"22" : "#241c14",
    border:`1px solid ${active ? C.flame : "#3a2f24"}`,
    color: active ? C.flame : C.dim,
  });

  const handleBegin = () => {
    let img = null;
    if (camOn) img = capture();
    onBegin(img);
  };

  return (
    <div className="rise">

      {/* goal */}
      <div style={{ background:"#1a1410", border:`1px solid ${goalMic.listening ? C.flame : "#2e2318"}`, borderRadius:13, padding:"12px 14px", marginBottom:10 }}>
        <textarea value={goal} onChange={(e) => setGoal(e.target.value)} rows={3}
          placeholder={GOAL_EXAMPLES[placeholderIdx]}
          style={{ width:"100%", fontSize:15, background:"transparent", border:"none", outline:"none", color:C.paper, resize:"none", fontFamily:"'Newsreader',serif", lineHeight:1.5, padding:0 }} />
        <div style={{ display:"flex", gap:8, marginTop:10 }}>
          <button className="btn disp" onClick={camOn ? stopCam : startCam} style={actionBtn(camOn)}>
            {camOn ? "📷 Stop camera" : "📷 Show me"}
          </button>
          <button className="btn disp" onClick={goalMic.toggle} style={actionBtn(goalMic.listening)}>
            {goalMic.listening ? "⏹ Stop" : "🎙 Talk to me"}
          </button>
        </div>
      </div>

      {/* camera preview */}
      {camOn && (
        <div style={{ borderRadius:12, overflow:"hidden", border:"1px solid #3a2f24", marginBottom:10 }}>
          <video ref={videoRef} autoPlay playsInline muted style={{ width:"100%", display:"block", maxHeight:200, objectFit:"cover", background:"#000" }} />
        </div>
      )}

      <button className="btn disp" disabled={!ready} onClick={handleBegin} style={{ width:"100%", marginTop:8, padding:15, fontSize:17, fontWeight:700, borderRadius:13,
        color: ready ? C.ink : C.dim,
        background: ready ? `linear-gradient(100deg,${C.ember},${C.flame})` : "#1f1810",
        boxShadow: ready ? `0 8px 30px ${C.flame}44` : "none",
        cursor: ready ? "pointer" : "default" }}>
        Let's go →
      </button>
    </div>
  );
}

function Active({ current, loading, stepNum, error, camOn, startCam, stopCam, videoRef, snapshot, userReport, setUserReport, selectedBranch, setSelectedBranch, submitReport, speak, timeEstimate, recap, recapLoading }) {
  const safety = current?.safety || "ok";
  const ring = safety==="stop" ? C.stop : safety==="caution" ? C.caution : C.flame;
  const confidenceBorder = current?.confidence === "low" ? "#ff9966" : current?.confidence === "medium" ? C.caution : ring;
  const reportMic = useMic(setUserReport);
  const branches = current?.branches || [];
  const [showBranches, setShowBranches] = useState(false);
  const canSubmit = !loading && (selectedBranch || userReport.trim() || snapshot);

  useEffect(() => { setShowBranches(false); }, [current]);

  return (
    <div className="rise">

      {/* safety banner */}
      {current && safety !== "ok" && (
        <div className="body rise" style={{ padding:"14px 16px", borderRadius:12, marginBottom:14,
          background: safety==="stop" ? "#3a1410" : "#3a2c10", border:`1.5px solid ${ring}`, color: safety==="stop" ? "#ffd9d2" : "#ffe9c2" }}>
          <div className="disp" style={{ fontWeight:800, fontSize:13, color:ring, marginBottom:3 }}>{safety==="stop" ? "⛔ STOP" : "⚠ CAUTION"}</div>
          <div style={{ fontSize:15, lineHeight:1.4 }}>{current.safetyNote}</div>
        </div>
      )}

      {/* step card */}
      <div style={{ position:"relative", borderRadius:16, marginBottom:12, overflow:"hidden",
        background:"linear-gradient(160deg,#2a2118,#1f1810)", border:"1px solid #3a2f24",
        borderLeft:`3px solid ${confidenceBorder}`, boxShadow:`0 8px 32px #00000044` }}>
        <div style={{ padding:"20px 18px 14px" }}>
          {loading && !current ? <Thinking /> : current ? (
            <p className="body" style={{ fontSize:21, lineHeight:1.4, margin:0, color:C.glow }}>{current.speak}</p>
          ) : null}
          {loading && current && <Thinking />}
        </div>
        {current && !loading && (
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"0 18px 14px" }}>
            <div style={{ display:"flex", gap:10, alignItems:"center" }}>
              {timeEstimate && <span className="body" style={{ fontSize:12, color:C.dim }}>⏱ {timeEstimate}</span>}
              {current.confidence === "low" && <span className="body" style={{ fontSize:12, color:"#ff9966" }}>best guess</span>}
              {current.confidence === "medium" && <span className="body" style={{ fontSize:12, color:C.caution }}>fairly confident</span>}
            </div>
            <button className="btn body" onClick={()=>speak(current.speak)} style={{ fontSize:12, color:C.dim, background:"transparent", padding:0 }}>🔊</button>
          </div>
        )}
      </div>

      {error && <div className="body" style={{ color:"#ffb4aa", fontSize:13, marginBottom:10 }}>{error}</div>}

      {!current?.done && (
        <>
          {/* branch buttons — hidden by default, expanded on request */}
          {branches.length > 0 && showBranches && (
            <div style={{ display:"flex", flexDirection:"column", gap:6, marginBottom:12 }}>
              {[...branches, "I'm stuck — rephrase this"].map((b) => {
                const isSelected = selectedBranch === b;
                const isElse = b.toLowerCase().includes("something else") || b.toLowerCase().includes("unexpected");
                const isStuck = b.startsWith("I'm stuck");
                return (
                  <button key={b} className="btn body" onClick={() => setSelectedBranch(isSelected ? null : b)}
                    style={{ textAlign:"left", padding:"11px 14px", borderRadius:10, fontSize:15, lineHeight:1.3,
                      background: isSelected ? (isStuck || isElse ? "#2a2118" : `${C.ok}18`) : "#1a1410",
                      border:`1px solid ${isSelected ? (isStuck || isElse ? C.ember : C.ok) : "#2e2318"}`,
                      color: isSelected ? (isStuck || isElse ? C.ember : "#a8dbb8") : isStuck ? C.dim : "#c7bba7" }}>
                    {isSelected && !isElse && !isStuck ? "✓ " : ""}{b}
                  </button>
                );
              })}
            </div>
          )}

          {/* camera preview */}
          {camOn && (
            <div style={{ borderRadius:12, overflow:"hidden", border:"1px solid #3a2f24", position:"relative", marginBottom:10 }}>
              <video ref={videoRef} autoPlay playsInline muted style={{ width:"100%", display:"block", maxHeight:220, objectFit:"cover", background:"#000" }} />
              <button className="btn body" onClick={stopCam} style={{ position:"absolute", top:8, right:8, fontSize:11, padding:"5px 10px", borderRadius:20, background:"#000a", color:"#fff" }}>✕</button>
            </div>
          )}
          {snapshot && !camOn && <img src={snapshot} alt="captured" style={{ width:72, borderRadius:8, marginBottom:10, border:"1px solid #3a2f24", display:"block" }} />}

          {/* reply bar */}
          <div style={{ background:"#1a1410", border:`1px solid ${reportMic.listening ? C.flame : "#2e2318"}`, borderRadius:13, padding:"12px 14px" }}>
            <textarea value={userReport} onChange={(e)=>setUserReport(e.target.value)} rows={2} placeholder="What happened? Or just tap a response above…"
              style={{ width:"100%", fontSize:15, background:"transparent", border:"none", outline:"none", color:C.paper, resize:"none", fontFamily:"'Newsreader',serif", lineHeight:1.45, padding:0 }} />
            <div style={{ display:"flex", gap:8, marginTop:10 }}>
              <button className="btn disp" onClick={camOn ? stopCam : startCam}
                style={{ flex:1, padding:"9px 0", fontSize:13, fontWeight:700, borderRadius:9,
                  background: camOn ? C.flame+"22" : "#241c14",
                  border:`1px solid ${camOn ? C.flame : "#3a2f24"}`,
                  color: camOn ? C.flame : C.dim }}>
                {camOn ? "Stop camera" : "Show me"}
              </button>
              <button className="btn disp" onClick={reportMic.toggle}
                style={{ flex:1, padding:"9px 0", fontSize:13, fontWeight:700, borderRadius:9,
                  background: reportMic.listening ? C.flame+"22" : "#241c14",
                  border:`1px solid ${reportMic.listening ? C.flame : "#3a2f24"}`,
                  color: reportMic.listening ? C.flame : C.dim }}>
                {reportMic.listening ? "⏹ Stop" : "🎙 Talk to me"}
              </button>
            </div>
          </div>

          {branches.length > 0 && (
            <button className="btn body" onClick={() => setShowBranches(v => !v)}
              style={{ fontSize:12, color:C.dim, background:"transparent", padding:"6px 0", textDecoration:"underline", display:"block", margin:"6px auto 0" }}>
              {showBranches ? "hide options" : "not sure? pick an option"}
            </button>
          )}

          <button className="btn disp" onClick={() => submitReport()} disabled={!canSubmit}
            style={{ width:"100%", marginTop:8, padding:14, fontSize:16, fontWeight:700, borderRadius:12,
              color: canSubmit ? C.ink : C.dim,
              background: loading ? "#5a4a38" : canSubmit ? `linear-gradient(100deg,${C.ember},${C.flame})` : "#1f1810",
              boxShadow: canSubmit && !loading ? `0 6px 24px ${C.flame}44` : "none",
              cursor: canSubmit ? "pointer" : "default" }}>
            {loading ? "thinking…" : "Confirm →"}
          </button>
        </>
      )}

      {current?.done && (
        <div className="body rise" style={{ textAlign:"center", padding:"20px 0" }}>
          <PilotLightSVG size={60} />
          <p style={{ fontSize:18, color:C.glow, marginTop:14 }}>You did the thing.</p>
          <p style={{ fontSize:14, color:C.dim }}>The flame goes out — you don't need it anymore. That's the point.</p>
          {recapLoading && <p style={{ fontSize:13, color:C.dim, marginTop:16 }}>Writing recap…</p>}
          {recap && (
            <div style={{ marginTop:20, textAlign:"left", padding:"16px 18px", borderRadius:14, background:"#1f1810", border:"1px solid #3a2f24" }}>
              <div className="disp" style={{ fontSize:11, color:C.ember, letterSpacing:0.5, marginBottom:8 }}>SESSION RECAP</div>
              <p style={{ fontSize:15, lineHeight:1.6, color:"#c7bba7", margin:0 }}>{recap}</p>
              <button className="btn body" onClick={() => navigator.clipboard?.writeText(recap)} style={{ marginTop:12, fontSize:12, color:C.dim, background:"transparent", padding:0, textDecoration:"underline" }}>copy</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Thinking() {
  return (
    <div style={{ display:"flex", gap:6, alignItems:"center" }}>
      {[0,1,2].map((i)=><span key={i} className="flame-dot" style={{ width:9, height:9, borderRadius:"50%", background:C.ember, animationDelay:`${i*0.2}s` }} />)}
      <span className="body" style={{ color:C.dim, fontSize:15, marginLeft:6 }}>reading the situation…</span>
    </div>
  );
}
