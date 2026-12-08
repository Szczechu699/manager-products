import { useCallback, useRef, useState } from "react";

/** Nagrywanie głosówki w przeglądarce (MediaRecorder). */
export function useRecorder() {
  const [recording, setRecording] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [mime, setMime] = useState("audio/mp4");
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);

  const start = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      rec.current = r;
      chunks.current = [];
      r.ondataavailable = (e) => chunks.current.push(e.data);
      setMime(r.mimeType || "audio/mp4");
      r.onstop = () => {
        const b = new Blob(chunks.current, { type: r.mimeType || "audio/mp4" });
        setBlob(b);
        setUrl(URL.createObjectURL(b));
        stream.getTracks().forEach((t) => t.stop());
      };
      r.start();
      setRecording(true);
    } catch {
      alert("Brak dostępu do mikrofonu");
    }
  }, []);

  const stop = useCallback(() => {
    rec.current?.stop();
    setRecording(false);
  }, []);

  const clear = useCallback(() => {
    setBlob(null);
    setUrl(null);
  }, []);

  return { recording, blob, url, mime, start, stop, clear, setBlob, setUrl, setMime };
}
