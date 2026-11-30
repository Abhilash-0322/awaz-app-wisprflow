import { Camera, FileImage, Loader2, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MedicineScanResult } from '../types';
import { getPresetMedicineScan, runMedicineOcr } from '../vision/medicineOcr';

interface ScannerScreenProps {
  geminiApiKey?: string;
  onScanComplete: (result: MedicineScanResult) => void;
  onClose: () => void;
}

export function ScannerScreen({
  geminiApiKey,
  onScanComplete,
  onClose,
}: ScannerScreenProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const hasGeminiVision = Boolean(
    (geminiApiKey ?? '').trim() ||
      ((import.meta.env.VITE_GEMINI_API_KEY as string | undefined) || '').trim()
  );

  useEffect(() => {
    let stream: MediaStream | null = null;
    let active = true;

    if (navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: 'environment' } })
        .then((s) => {
          if (!active) {
            s.getTracks().forEach((t) => t.stop());
            return;
          }
          stream = s;
          if (videoRef.current) {
            videoRef.current.srcObject = s;
            setCameraReady(true);
          }
        })
        .catch(() => {
          if (active) {
            setCameraError(
              'Camera access unavailable. Upload a strip photo or test with a sample strip below.'
            );
          }
        });
    } else {
      setCameraError('Camera not supported on this device.');
    }

    return () => {
      active = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const handleCaptureFrame = async () => {
    if (!videoRef.current || !canvasRef.current) return;
    setScanning(true);
    try {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
      const result = await runMedicineOcr(canvas, geminiApiKey);
      onScanComplete(result);
    } finally {
      setScanning(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanning(true);
    try {
      const result = await runMedicineOcr(file, geminiApiKey);
      onScanComplete(result);
    } finally {
      setScanning(false);
    }
  };

  return (
    <section className="rounded-3xl border border-[#CBE0E2] bg-white p-4 shadow-md">
      <div className="flex items-center justify-between pb-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#0F2426]">
            Medicine & Prescription Reader
          </h2>
          <p className="text-xs font-medium text-[#4A6B6E]">
            Hold the medicine strip steady in good light
          </p>
          <span
            className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              hasGeminiVision
                ? 'bg-[#D1FAE5] text-[#065F46]'
                : 'bg-[#FEF3C7] text-[#92400E]'
            }`}
          >
            {hasGeminiVision
              ? 'Vision Pipeline: Main (Gemini 3.8 Live)'
              : 'Vision Pipeline: Fallback (Tesseract.js Local)'}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full bg-[#EDF4F5] p-2 text-[#0F2426]"
          aria-label="Close scanner"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="relative overflow-hidden rounded-2xl bg-[#0F2426] aspect-[4/3] flex items-center justify-center">
        {cameraError ? (
          <p className="px-6 text-center text-sm font-medium text-white/85">
            {cameraError}
          </p>
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="h-full w-full object-cover"
          />
        )}
        <div className="pointer-events-none absolute inset-4 rounded-xl border-2 border-dashed border-[#34D399]/80" />
        {scanning && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 text-white">
            <Loader2 className="h-10 w-10 animate-spin" />
            <p className="mt-2 text-sm font-bold">Reading label safely...</p>
          </div>
        )}
      </div>
      <canvas ref={canvasRef} className="hidden" />

      <div className="mt-4 grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={!cameraReady || scanning}
          onClick={handleCaptureFrame}
          className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-[#0B6E75] px-4 py-3 text-sm font-bold text-white disabled:opacity-40"
        >
          <Camera className="h-5 w-5" />
          Capture Strip
        </button>

        <button
          type="button"
          disabled={scanning}
          onClick={() => fileInputRef.current?.click()}
          className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border-2 border-[#0B6E75] bg-[#E6F4F5] px-4 py-3 text-sm font-bold text-[#0B6E75]"
        >
          <FileImage className="h-5 w-5" />
          Upload Photo
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileUpload}
          className="hidden"
        />
      </div>

      <div className="mt-4 border-t border-[#E2EEF0] pt-3">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#4A6B6E]">
          <Sparkles className="h-3.5 w-3.5 text-[#D97706]" />
          Instant Demo Strips
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onScanComplete(getPresetMedicineScan('paracetamol'))}
            className="rounded-xl border border-[#CBE0E2] bg-[#F4F9FA] px-3 py-2.5 text-left text-xs font-bold text-[#0F2426] hover:bg-[#E6F4F5]"
          >
            Paracetamol 500mg Strip
          </button>
          <button
            type="button"
            onClick={() => onScanComplete(getPresetMedicineScan('blurry'))}
            className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2.5 text-left text-xs font-bold text-[#92400E] hover:bg-[#FEF3C7]"
          >
            Blurry Handwritten Rx
          </button>
        </div>
      </div>
    </section>
  );
}
