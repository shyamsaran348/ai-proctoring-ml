import React, { useRef, useState, useCallback, useEffect } from 'react';
import { Camera, CheckCircle, ShieldCheck, AlertTriangle } from 'lucide-react';
import { apiForm } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { Alert, Button, Spinner } from '../ui';
import StepFrame from './StepFrame';

export default function BiometricOnboarding({ sessionId, onVerified }) {
  const { user } = useAuth();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const activeStreamRef = useRef(null);
  
  const [streamActive, setStreamActive] = useState(false);
  const [step, setStep] = useState(1); // 1 = Face, 2 = ID Card, 3 = Complete
  const [statusMsg, setStatusMsg] = useState('Centre your face in the oval, in good light.');
  const [errorMsg, setErrorMsg] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Initialize Camera
  useEffect(() => {
    const startCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
          video: { width: 640, height: 480, facingMode: "user" },
          audio: false 
        });
        activeStreamRef.current = stream;
        
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          setStreamActive(true);
        }
      } catch {
        setErrorMsg('The camera is blocked or unavailable. Allow camera access in your browser, then reload.');
      }
    };
    startCamera();

    return () => {
      if (activeStreamRef.current) {
         activeStreamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  const captureFrame = useCallback(() => {
    if (!videoRef.current || !canvasRef.current) return null;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    
    // Convert to strict Base64 exactly like the Python backend expects
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    return dataUrl.split(',')[1];
  }, []);

  const handleCaptureFace = async () => {
    setErrorMsg(null);
    setIsProcessing(true);
    setStatusMsg('Comparing with your registered photo…');
    
    const base64Image = captureFrame();
    if (!base64Image) {
       setErrorMsg("No photo could be taken. Is the camera on?");
       setIsProcessing(false);
       return;
    }

    try {
      const fd = new FormData();
      fd.append('image', base64Image); // Matched with backend 'image' key
      fd.append('student_id', user?.username || user?.email || '');
      
      const res = await apiForm.post(`/sessions/${sessionId}/verify_face_snapshot/`, fd);
      
      if (res.data.verified) {
         setStep(3);
         setStatusMsg('Face verified.');
         setTimeout(() => {
            onVerified();
         }, 1500);
      } else {
         setErrorMsg(res.data.error || 'Identity verification failed. Please try again.');
         setStatusMsg('Position your face clearly.');
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.error || 'Verification failed because of a server problem. Try again.');
      setStatusMsg('Position your face clearly.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCaptureID = async () => {
    setErrorMsg(null);
    setIsProcessing(true);
    setStatusMsg('Checking your ID card...');
    
    const base64Image = captureFrame();
    if (!base64Image) return setIsProcessing(false);

    try {
      const fd = new FormData();
      fd.append('id_card_data', base64Image);
      fd.append('student_id', user?.username || user?.email || '');
      
      const res = await apiForm.post(`/sessions/${sessionId}/capture_id_card/`, fd);
      
      if (res.data.verified) {
         setStep(3);
         setStatusMsg('Identity verified.');
         setTimeout(() => {
            onVerified();
         }, 1500);
      } else {
         setErrorMsg(res.data.error || 'Failed to validate ID Card.');
         setStatusMsg('Hold your ID Card clearly to the camera.');
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.error || 'Server error during ID validation.');
      setStatusMsg('Hold your ID Card clearly to the camera.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <StepFrame step={4} title="Confirm your identity"
      description="Look at the camera. Your face is compared with the photo you registered.">
      <div className="relative aspect-video w-full overflow-hidden rounded-md border border-stone-200 bg-stone-900">
        <video ref={videoRef} autoPlay playsInline muted
          className={`h-full w-full object-cover ${streamActive ? 'opacity-100' : 'opacity-0'}`} />
        {!streamActive && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-[13px] text-stone-300">
            <Spinner size={16} className="text-stone-400" /> Starting camera…
          </div>
        )}
        {streamActive && step === 1 && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-6 left-1/2 aspect-[3/4] -translate-x-1/2 rounded-[50%] border-2 border-dashed border-white/60" />
        )}
        {streamActive && step === 2 && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-10 rounded-md border-2 border-dashed border-white/60" />
        )}
      </div>
      <canvas ref={canvasRef} className="hidden" />

      {errorMsg && <Alert icon={AlertTriangle} className="mt-4">{errorMsg}</Alert>}

      {step === 3 ? (
        <p className="mt-5 flex items-center justify-center gap-2 text-sm font-medium text-green-800">
          <CheckCircle size={18} aria-hidden="true" /> Identity confirmed. Opening your exam…
        </p>
      ) : (
        <>
          <p className="mt-4 text-center text-[13px] text-stone-600">{statusMsg}</p>
          <Button size="lg" className="mt-4 w-full" icon={step === 1 ? Camera : ShieldCheck}
            loading={isProcessing} disabled={!streamActive}
            onClick={step === 1 ? handleCaptureFace : handleCaptureID}>
            {isProcessing ? 'Checking…' : step === 1 ? 'Take photo and verify' : 'Scan ID card'}
          </Button>
        </>
      )}
    </StepFrame>
  );
}
