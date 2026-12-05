import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import type { IScannerControls } from "@zxing/browser";
import { Camera, Keyboard, ScanBarcode, X } from "lucide-react";

interface BarcodeScannerModalProps {
  onDetected: (barcode: string) => void;
  onClose: () => void;
}

const BarcodeScannerModal = ({
  onDetected,
  onClose,
}: BarcodeScannerModalProps) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const handledRef = useRef(false);
  const onDetectedRef = useRef(onDetected);

  const [manual, setManual] = useState("");
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(true);
  const [isDesktop] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia?.("(pointer: fine)").matches,
  );

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    const reader = new BrowserMultiFormatReader();
    let cancelled = false;

    const stopCamera = () => {
      controlsRef.current?.stop();
      controlsRef.current = null;
      const stream = videoRef.current?.srcObject as MediaStream | null;
      stream?.getTracks().forEach((track) => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };

    const startCamera = async () => {
      try {
        if (!videoRef.current) return;

        const controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" } } },
          videoRef.current,
          (result, _error, scanControls) => {
            if (!result || handledRef.current) return;
            handledRef.current = true;
            scanControls.stop();
            if (navigator.vibrate) navigator.vibrate(80);
            onDetectedRef.current(result.getText());
          },
        );

        if (cancelled) {
          controls.stop();
        } else {
          controlsRef.current = controls;
          setStarting(false);
        }
      } catch (err: any) {
        if (cancelled) return;
        setStarting(false);
        setError(
          err?.name === "NotAllowedError" ||
            err?.name === "PermissionDeniedError"
            ? "Camera access was denied. Allow camera access, or type the barcode below."
            : "Camera could not be started. Type the barcode below, or use a USB scanner.",
        );
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, []);

  const submitManual = () => {
    const value = manual.trim();
    if (!value) return;
    handledRef.current = true;
    controlsRef.current?.stop();
    onDetectedRef.current(value);
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl overflow-hidden flex flex-col max-h-[95dvh] shadow-2xl">
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-gray-100 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="bg-[#0F4C3A]/10 text-[#0F4C3A] p-2 rounded-lg">
              <ScanBarcode size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900">
                Scan barcode
              </h2>
              <p className="text-[11px] text-gray-500">
                Point the camera at the barcode on the medicine pack
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-700 bg-gray-50 hover:bg-gray-100 rounded-full p-1.5 transition-colors"
            aria-label="Close scanner"
          >
            <X size={18} />
          </button>
        </div>

        <div className="relative bg-black aspect-[4/3] sm:aspect-video shrink-0">
          <video
            ref={videoRef}
            className="w-full h-full object-cover"
            muted
            playsInline
          />

          {!error && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="relative w-4/5 h-1/2 border-2 border-white/80 rounded-xl">
                <div className="absolute left-2 right-2 top-1/2 h-0.5 bg-red-500/80 animate-pulse" />
              </div>
            </div>
          )}

          {starting && !error && (
            <div className="absolute inset-0 flex items-center justify-center">
              <p className="text-white/80 text-sm font-medium animate-pulse">
                Starting camera...
              </p>
            </div>
          )}

          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center px-6">
              <Camera className="text-white/50" size={36} />
              <p className="text-sm text-white/80">{error}</p>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-gray-100 bg-gray-50/70 shrink-0">
          <label className="text-[11px] font-bold uppercase tracking-wide text-gray-500 flex items-center gap-1.5 mb-1.5">
            <Keyboard size={13} /> Or type / use a USB scanner
          </label>
          <div className="flex gap-2">
            <input
              autoFocus={isDesktop}
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  submitManual();
                }
              }}
              inputMode="numeric"
              placeholder="Barcode number"
              className="flex-1 min-w-0 border border-gray-200 rounded-lg px-3 py-2.5 text-sm font-medium focus:outline-none focus:border-[#0F4C3A] focus:ring-1 focus:ring-[#0F4C3A] bg-white"
            />
            <button
              type="button"
              onClick={submitManual}
              className="shrink-0 bg-[#0F4C3A] hover:bg-[#0c3b2d] text-white px-4 py-2.5 rounded-lg text-sm font-bold transition-colors"
            >
              Use
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BarcodeScannerModal;
