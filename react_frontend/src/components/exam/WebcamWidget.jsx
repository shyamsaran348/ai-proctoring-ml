import React, { useRef, useEffect, useState, useCallback } from 'react';
import { CameraOff, Mic, MicOff } from 'lucide-react';
import api from '../../services/api';

export default function WebcamWidget({ sessionId, onRiskUpdate, onError }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [streamActive, setStreamActive] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const consecutiveFailures = useRef(0);
  const [networkWarning, setNetworkWarning] = useState(false);
  
  // Audio Telemetry Ref
  const analyser = useRef(null);
  const dataArray = useRef(null);
  const [volume, setVolume] = useState(0);

  // Always call the latest callbacks from inside the long-lived interval.
  const onRiskUpdateRef = useRef(onRiskUpdate);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onRiskUpdateRef.current = onRiskUpdate;
    onErrorRef.current = onError;
  }, [onRiskUpdate, onError]);

  const getAverageVolume = useCallback(() => {
    if (!analyser.current || !dataArray.current) return 0;
    analyser.current.getByteTimeDomainData(dataArray.current);
    
    let sum = 0;
    for (let i = 0; i < dataArray.current.length; i++) {
      const v = (dataArray.current[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / dataArray.current.length);
    return Math.min(rms * 5, 1); // Normalize and scale for sensitivity
  }, []);

  const captureFrame = useCallback(() => {
    if (!videoRef.current || !canvasRef.current) return null;
    const video = videoRef.current;
    if (video.videoWidth === 0 || video.videoHeight === 0) return null;

    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    return dataUrl.split(',')[1];
  }, []);

  useEffect(() => {
    // `cancelled` guards against getUserMedia resolving after unmount (e.g. React
    // StrictMode's mount/unmount/mount in dev), which would otherwise leave an
    // orphaned upload loop and a camera that never turns off.
    let cancelled = false;
    let stream = null;
    let audioCtx = null;
    let intervalId = null;
    let inFlight = false;

    const tick = async () => {
      const frameData = captureFrame();
      const currentVolume = getAverageVolume();
      setVolume(currentVolume);

      // Skip if no frame yet, or if the previous frame is still being analysed.
      if (!frameData || inFlight) return;
      inFlight = true;

      try {
        const res = await api.post(`/sessions/${sessionId}/frame/`, {
          frame: frameData,
          audio_volume: currentVolume
        });
        if (cancelled) return;

        // Successful response clears consecutive failure triggers
        consecutiveFailures.current = 0;
        setNetworkWarning(false);

        // Extract response metrics (including faculty commands)
        const data = res.data || {};
        // 'SAFE' is the engine's "no violation" marker, not a violation.
        const violation = data.violation_type && data.violation_type !== 'SAFE' ? data.violation_type : null;

        onRiskUpdateRef.current?.({
          risk: data.risk_score || 0,
          violation,
          components: data, // Pass full telemetry for drill-down
          last_command: data.last_command || 'NONE'
        });
      } catch (err) {
        if (cancelled) return;
        console.warn("Frame upload failed:", err.message);
        consecutiveFailures.current += 1;
        if (consecutiveFailures.current >= 3) {
          setNetworkWarning(true);
        }
      } finally {
        inFlight = false;
      }
    };

    const initMedia = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ 
            video: { width: 640, height: 480, facingMode: "user" },
            audio: true 
        });
        if (cancelled) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        
        if (videoRef.current) {
            videoRef.current.srcObject = stream;
            setStreamActive(true);
            setMicActive(true);
            
            // Initialize Audio Analyzer
            try {
              audioCtx = new (window.AudioContext || window.webkitAudioContext)();
              const source = audioCtx.createMediaStreamSource(stream);
              analyser.current = audioCtx.createAnalyser();
              analyser.current.fftSize = 256;
              source.connect(analyser.current);
              dataArray.current = new Uint8Array(analyser.current.frequencyBinCount);
            } catch (e) {
              console.warn("Audio analysis failed to initialize:", e);
            }
            
            // Start the background proctoring loop
            intervalId = setInterval(tick, 1500);
        }
      } catch {
        if (cancelled) return;
        setStreamActive(false);
        setMicActive(false);
        onErrorRef.current?.('Camera or microphone blocked. Allow access to both in your browser to continue.');
      }
    };

    initMedia();

    return () => {
      cancelled = true;
      if (intervalId) clearInterval(intervalId);
      if (stream) stream.getTracks().forEach(track => track.stop());
      if (audioCtx) audioCtx.close().catch(() => {});
      analyser.current = null;
      dataArray.current = null;
    };
  }, [sessionId, captureFrame, getAverageVolume]);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-md border border-stone-200 bg-stone-900">
      {!streamActive && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 text-center text-[13px] text-stone-300">
          <CameraOff size={22} className="text-stone-500" aria-hidden="true" />
          Starting camera and microphone…
        </div>
      )}

      {networkWarning && (
        <div role="alert" className="absolute inset-x-2 bottom-2 z-20 rounded bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
          Frames are not reaching the exam server. Check your internet connection.
        </div>
      )}

      <video ref={videoRef} autoPlay playsInline muted
        className={`h-full w-full object-cover transition-opacity duration-500 ${streamActive ? 'opacity-100' : 'opacity-0'}`} />
      <canvas ref={canvasRef} className="hidden" />

      <div className="absolute right-2 top-2 z-20 flex items-center gap-2 rounded bg-stone-900/70 px-2 py-1 text-[11px] text-white">
        <span className="flex items-center gap-1">
          <span className={`h-1.5 w-1.5 rounded-full ${streamActive ? 'bg-red-500' : 'bg-stone-500'}`} aria-hidden="true" />
          {streamActive ? 'Camera on' : 'Camera off'}
        </span>
        <span className="flex items-center gap-1" title="Microphone level">
          {micActive ? <Mic size={11} aria-hidden="true" /> : <MicOff size={11} className="text-stone-400" aria-hidden="true" />}
          <span className="h-1 w-10 overflow-hidden rounded-full bg-white/20">
            <span className="block h-full bg-white/80 transition-[width] duration-200" style={{ width: `${volume * 100}%` }} />
          </span>
        </span>
      </div>
    </div>
  );
}
