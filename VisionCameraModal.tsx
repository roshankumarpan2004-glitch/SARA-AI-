import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  ImagePlus,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import type { VisionImagePayload } from "../types";
import {
  captureVideoFrameForVision,
  getCameraCapabilityStatus,
} from "../utils/vision";

interface VisionCameraModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCaptured: (image: VisionImagePayload) => void;
  onFallbackUpload: () => void;
}

type CameraModalPhase =
  | "permission-prompt"
  | "requesting"
  | "streaming"
  | "error";

export function VisionCameraModal({
  isOpen,
  onClose,
  onCaptured,
  onFallbackUpload,
}: VisionCameraModalProps) {
  const [phase, setPhase] = useState<CameraModalPhase>("permission-prompt");
  const [facingMode, setFacingMode] = useState<"environment" | "user">(
    "environment"
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [capturedPreview, setCapturedPreview] =
    useState<VisionImagePayload | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCameraWithPermission = useCallback(
    async (requestedFacing: "environment" | "user") => {
      stopCameraStream();
      setCapturedPreview(null);
      setErrorMessage(null);

      const cap = getCameraCapabilityStatus();
      if (!cap.supported) {
        setPhase("error");
        setErrorMessage(
          cap.reason ||
            "Camera access isn't supported in this browser. You can upload an image instead."
        );
        return;
      }

      setPhase("requesting");
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: requestedFacing } },
            audio: false,
          });
        } catch {
          // Fallback without facingMode constraint if desktop/single webcam rejects ideal constraint
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;
        setPhase("streaming");
        // Attach stream on next tick once <video> mounts
        window.requestAnimationFrame(() => {
          if (videoRef.current && streamRef.current) {
            videoRef.current.srcObject = streamRef.current;
            void videoRef.current.play().catch(() => {
              // Autoplay handled by muted + playsInline
            });
          }
        });
      } catch (err) {
        stopCameraStream();
        setPhase("error");
        const name = err instanceof Error ? err.name : "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          setErrorMessage(
            "Camera permission was denied. Please allow camera access in your browser settings or upload an image from your device."
          );
        } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
          setErrorMessage(
            "No camera device was found on this device. Please upload an image instead."
          );
        } else if (name === "NotReadableError" || name === "TrackStartError") {
          setErrorMessage(
            "Your camera appears to be in use by another app. Close the other app or upload an image instead."
          );
        } else {
          setErrorMessage(
            "Could not access the camera in this browser preview. You can upload an image from your device instead."
          );
        }
      }
    },
    [stopCameraStream]
  );

  // Reset to permission prompt every time modal opens; always stop camera when closed
  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      setPhase("permission-prompt");
      setErrorMessage(null);
      setCapturedPreview(null);
      return;
    }
    setPhase("permission-prompt");
    setErrorMessage(null);
    setCapturedPreview(null);
    return () => {
      stopCameraStream();
    };
  }, [isOpen, stopCameraStream]);

  // Keep video element synced with active stream
  useEffect(() => {
    if (
      phase === "streaming" &&
      !capturedPreview &&
      videoRef.current &&
      streamRef.current
    ) {
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
      }
      void videoRef.current.play().catch(() => {});
    }
  }, [capturedPreview, phase]);

  if (!isOpen) return null;

  const handleCaptureFrame = () => {
    if (!videoRef.current) return;
    try {
      const payload = captureVideoFrameForVision(videoRef.current);
      stopCameraStream();
      setCapturedPreview(payload);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not capture a photo from the camera."
      );
    }
  };

  const handleConfirmCaptured = () => {
    if (!capturedPreview) return;
    stopCameraStream();
    onCaptured(capturedPreview);
    onClose();
  };

  const handleSwitchCamera = () => {
    const nextFacing = facingMode === "environment" ? "user" : "environment";
    setFacingMode(nextFacing);
    void startCameraWithPermission(nextFacing);
  };

  const handleUploadFallback = () => {
    stopCameraStream();
    onClose();
    onFallbackUpload();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="SARA Smart Camera"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#131822]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              SARA Smart Camera
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCameraStream();
              onClose();
            }}
            aria-label="Close camera dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {/* Step 1: Explicit Camera Permission Prompt */}
          {phase === "permission-prompt" && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-4 dark:border-teal-800/50 dark:bg-teal-950/30">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700 dark:text-teal-400" />
                <div className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Camera Permission Required
                  </p>
                  <p className="mt-1">
                    SARA asks your permission before turning on the camera. Photos
                    are only analyzed when you capture and send them, and camera
                    access stops immediately afterward.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleUploadFallback}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Upload Image Instead</span>
                </button>
                <button
                  type="button"
                  onClick={() => void startCameraWithPermission(facingMode)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Allow Camera Access</span>
                </button>
              </div>
            </div>
          )}

          {phase === "requesting" && (
            <div className="py-10 text-center text-xs text-slate-600 dark:text-slate-300">
              Waiting for browser camera permission...
            </div>
          )}

          {phase === "error" && (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p className="leading-relaxed">
                  {errorMessage ||
                    "Unable to start the camera. You can upload an image from your device instead."}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void startCameraWithPermission(facingMode)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Retry Camera</span>
                </button>
                <button
                  type="button"
                  onClick={handleUploadFallback}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Upload Image Instead</span>
                </button>
              </div>
            </div>
          )}

          {phase === "streaming" && (
            <div className="space-y-3.5">
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-slate-800">
                {capturedPreview ? (
                  <img
                    src={capturedPreview.previewDataUrl}
                    alt="Captured preview for SARA"
                    className="max-h-[320px] w-full object-contain"
                  />
                ) : (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="max-h-[320px] w-full object-cover"
                  />
                )}
              </div>

              {errorMessage && (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {errorMessage}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                {!capturedPreview ? (
                  <>
                    <button
                      type="button"
                      onClick={handleSwitchCamera}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Switch Camera</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCaptureFrame}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>Capture Photo</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void startCameraWithPermission(facingMode)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Retake</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmCaptured}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                    >
                      <span>Use This Photo</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
