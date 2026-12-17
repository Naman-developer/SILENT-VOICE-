import AvatarStage from "./components/AvatarStage";
import VocabularyTracker from "./features/dataset/VocabularyTracker";
import DatasetDashboard from "./features/dataset/DatasetDashboard";
import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Camera,
  Captions,
  CircleHelp,
  Hand,
  Languages,
  Mic,
  Settings2,
  ShieldCheck,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import HandTracker from "./components/HandTracker";
import "./App.css";

type Mode = "sign" | "speech";
type SpeechRecognitionResult = {
  transcript: string;
};

type SpeechRecognitionEvent = {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: SpeechRecognitionResult;
  }>;
};

type SpeechRecognitionInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function createSpeechRecognition() {
  const browser = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };

  const Recognition =
    browser.SpeechRecognition ?? browser.webkitSpeechRecognition;

  return Recognition ? new Recognition() : null;
}

function App() {
  const [mode, setMode] = useState<Mode>("sign");
  const [language, setLanguage] = useState("English");
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [text, setText] = useState("");
  const [preparedText, setPreparedText] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [speechError, setSpeechError] = useState("");
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  function toggleSpeechRecognition() {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const recognition = createSpeechRecognition();

    if (!recognition) {
      setSpeechError(
        "Speech recognition is not supported in this browser. Try Google Chrome."
      );
      return;
    }

    recognition.lang = language === "Hindi" ? "hi-IN" : "en-IN";
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let transcript = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }

      setText((previous) => {
        const earlier = previous.trim();
        return earlier ? `${earlier} ${transcript}`.trim() : transcript.trim();
      });
    };

    recognition.onerror = (event) => {
      setSpeechError(`Microphone error: ${event.error}`);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setSpeechError("");

    try {
      recognition.start();
      setIsListening(true);
    } catch {
      setSpeechError("Could not start the microphone. Please try again.");
      setIsListening(false);
    }
  }
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!cameraOn) return;

    let stream: MediaStream | null = null;
    let cancelled = false;

    async function startCamera() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Camera access is unavailable. Open this app in a supported browser using localhost or HTTPS.");
        }

        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          mediaStream.getTracks().forEach((track) => track.stop());
          return;
        }

        stream = mediaStream;

        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
          await videoRef.current.play();
        }
      } catch (error) {
        if (cancelled) return;

        const message =
          error instanceof Error ? error.message : "Unable to access the camera.";

        setCameraError(
          message.includes("NotAllowedError")
            ? "Camera permission was denied. Allow camera access in your browser settings and try again."
            : message.includes("NotFoundError")
              ? "No camera was found. Connect a camera and try again."
              : message.includes("NotReadableError")
                ? "The camera may be in use by another app. Close that app and try again."
                : message,
        );
        setCameraOn(false);
      }
    }

    setCameraError("");
    void startCamera();

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());

      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };
  }, [cameraOn]);

  function toggleCamera() {
    setCameraError("");
    setCameraOn((current) => !current);
  }
  const signVocabulary: Record<string, string> = {
    "thank you": "THANK YOU",
    thanks: "THANK YOU",
    hello: "HELLO",
    please: "PLEASE",
    yes: "YES",
    no: "NO",
  };

  // Match longer phrases first so "thank you" is treated as one sign.
  const normalizedPreparedText = preparedText
    .toLowerCase()
    .replace(/[^a-z0-9\s']/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  const signPhrases = Object.keys(signVocabulary).sort(
    (a, b) => b.split(" ").length - a.split(" ").length || b.length - a.length,
  );

  const matchedSigns: string[] = [];
  const remainingWords = normalizedPreparedText.split(" ").filter(Boolean);

  for (let i = 0; i < remainingWords.length;) {
    let matchedPhrase: string | undefined;

    for (const phrase of signPhrases) {
      const phraseWords = phrase.split(" ");
      const candidate = remainingWords.slice(i, i + phraseWords.length).join(" ");

      if (candidate === phrase) {
        matchedPhrase = phrase;
        break;
      }
    }

    if (matchedPhrase) {
      matchedSigns.push(signVocabulary[matchedPhrase]);
      i += matchedPhrase.split(" ").length;
    } else {
      i += 1;
    }
  }

  const [activeSignIndex, setActiveSignIndex] = useState(0);
  const matchedSignsKey = matchedSigns.join("|");

  useEffect(() => {
    setActiveSignIndex(0);

    if (mode !== "speech" || matchedSigns.length <= 1) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setActiveSignIndex((current) => (current + 1) % matchedSigns.length);
    }, 2500);

    return () => window.clearInterval(intervalId);
  }, [mode, preparedText, matchedSignsKey]);
  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Silent Voice home">
          <span className="brand-mark"><Hand size={23} /></span>
          <span>
            <strong>silent voice</strong>
            <small>COMMUNICATION, WITHOUT BARRIERS</small>
          </span>
        </a>

        <div className="header-actions">
          <span className="privacy-label">
            <ShieldCheck size={16} /> On-device privacy
          </span>
          <button className="icon-button" aria-label="Help">
            <CircleHelp size={19} />
          </button>
          <button className="icon-button" aria-label="Settings">
            <Settings2 size={19} />
          </button>
        </div>
      </header>

      <section className="welcome">
        <div>
          <div className="eyebrow"><Sparkles size={15} /> YOUR SPACE TO CONNECT</div>
          <h1>Understanding, <span>in every way.</span></h1>
          <p>Bridge sign language and spoken words, one conversation at a time.</p>
        </div>
        <label className="language-picker">
          <Languages size={18} />
          <select value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option>English</option>
            <option>Hindi</option>
          </select>
        </label>
      </section>

      <section className="mode-switch" aria-label="Conversation direction">
        <button
          className={mode === "sign" ? "mode-tab active" : "mode-tab"}
          onClick={() => setMode("sign")}
        >
          <Hand size={19} />
          <span><strong>Sign to voice</strong><small>Sign → Spoken words</small></span>
        </button>
        <button
          className={mode === "speech" ? "mode-tab active" : "mode-tab"}
          onClick={() => setMode("speech")}
        >
          <AudioLines size={20} />
          <span><strong>Speech to sign</strong><small>Spoken words → Sign</small></span>
        </button>
      </section>

      <section className="workspace">
        <article className="panel camera-panel">
          <div className="panel-heading">
            <div>
              <span className="step-label">01 / INPUT</span>
              <h2>{mode === "sign" ? "Show your sign" : "Say what you mean"}</h2>
            </div>
            <span className="live-badge"><span /> {mode === "sign" && cameraOn ? "CAMERA ON" : "READY"}</span>
          </div>

          {mode === "sign" ? (
            <div className="camera-stage">
              {cameraOn ? (
                <div className="camera-preview">
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                    aria-label="Live camera preview"
                    style={{
                      display: "block",
                      width: "100%",
                      maxHeight: "360px",
                      objectFit: "cover",
                      borderRadius: "14px",
                      background: "#17252a",
                      transform: "scaleX(-1)",
                    }}
                  />
                  <HandTracker videoRef={videoRef} active={cameraOn} />
                  <p className="camera-message">
                    <strong>Camera is active</strong>
                    <span>Your video is being processed locally by this preview. Sign recognition is not connected yet.</span>
                  </p>
                </div>
              ) : (
                <>
                  <div className="camera-art"><Hand size={65} strokeWidth={1.15} /></div>
                  <div className="camera-message">
                    <strong>Your camera, your space</strong>
                    <p>Enable your camera to prepare for sign recognition.</p>
                  </div>
                </>
              )}

              {cameraError && (
                <p role="alert" className="camera-error">
                  {cameraError}
                </p>
              )}

              <button className="primary-button" onClick={toggleCamera}>
                {cameraOn ? <X size={18} /> : <Camera size={18} />}
                {cameraOn ? "Turn camera off" : "Start camera"}
              </button>
              <span className="stage-footnote">
                <ShieldCheck size={14} /> No video is uploaded or recorded by this interface.
              </span>
            </div>
          ) : (
            <div className="speech-stage">
              <div className="speech-icon"><Mic size={35} /></div>
              <h3>Let your words be seen</h3>
              <p>Type a phrase below to preview the speech-to-sign workflow.</p>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Type a message, e.g. Hello, how are you?"
                rows={4}
              />
              <button
                className="primary-button"
                type="button"
                onClick={toggleSpeechRecognition}
              >
                <Mic size={18} />
                {isListening ? "Stop listening" : "Speak into microphone"}
              </button>

              {speechError && (
                <p role="alert" className="camera-error">
                  {speechError}
                </p>
              )}
              <button
                className="primary-button"
                onClick={() => setPreparedText(text.trim())}
                disabled={!text.trim()}
              >
                <Captions size={18} />
                Prepare message
              </button>
            </div>
          )}
        </article>

        <article className="panel output-panel">
          <div className="panel-heading">
            <div>
              <span className="step-label">02 / OUTPUT</span>
              <h2>{mode === "sign" ? "Your words, spoken" : "Your message in signs"}</h2>
            </div>
            <span className="output-icon"><Volume2 size={19} /></span>
          </div>

          <div className="output-stage">
            {mode === "speech" && preparedText ? (
              <>
                <h3>Prepared message</h3>
                <p>{preparedText}</p>

                {matchedSigns.length > 0 ? (
                  <div className="sign-results">
                    <div className="sign-card">
                      <AvatarStage sign={matchedSigns[activeSignIndex] ?? matchedSigns[0]} />
                      <h3>{matchedSigns[activeSignIndex] ?? matchedSigns[0]}</h3>
                      <p>
                        Sign {activeSignIndex + 1} of {matchedSigns.length} · changing every 2.5 seconds
                      </p>
                      <p>3D avatar preview · gesture not yet verified</p>
                    </div>
                  </div>
                ) : (
                  <p>
                    No matching signs found. Try: hello, thank you, please, yes, or no.
                  </p>
                )}

                <p>
                  These are vocabulary matches, not animated or verified ISL sign
                  demonstrations. Real sign clips still need to be added.
                </p>
              </>
            ) : (
              <>
                <div className="output-illustration">
                  {mode === "sign" ? <AudioLines size={38} /> : <Hand size={38} />}
                </div>
                <h3>
                  {mode === "sign"
                    ? "Your conversation starts here"
                    : "Your signs will appear here"}
                </h3>
                <p>
                  {mode === "sign"
                    ? "Recognized signs and captions will appear here when the recognition model is connected."
                    : "Type or speak a message, then select Prepare message to match supported vocabulary."}
                </p>
                <div className="status-row">
                  <span className="status-dot" />
                  {mode === "sign"
                    ? cameraOn
                      ? "Camera ready — awaiting recognition model"
                      : "Waiting for sign input"
                    : "Waiting for a message"}
                </div>
              </>
            )}
          </div>

          <div className="output-footer">
            <div><Captions size={17} /><span>Live captions</span></div>
            <div><Volume2 size={17} /><span>{language} voice</span></div>
          </div>
        </article>
      </section>

      <section className="bottom-note">
        <ShieldCheck size={18} />
        <div>
          <strong>Designed with privacy in mind</strong>
          <p>This prototype can show a live camera preview, but it does not yet recognize signs or translate messages. Camera access is optional and stops when you turn it off or leave this view.</p>
        </div>
      </section>
      <DatasetDashboard />
      <VocabularyTracker />
      <footer>
        <span>SILENT VOICE · EARLY PROTOTYPE</span>
        <span>Made for more accessible conversations <Hand size={14} /></span>
      </footer>
    </main >
  );
}

export default App;


