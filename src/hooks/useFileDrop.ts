import { useEffect, useState, useRef } from "react";

function hasOpenModal(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
}

export function useFileDrop(onFiles: (files: File[]) => void) {
  const [isDragging, setIsDragging] = useState(false);
  const dragCounter = useRef(0);

  useEffect(() => {
    const reset = () => {
      dragCounter.current = 0;
      setIsDragging(false);
    };

    const handleDragEnter = (e: DragEvent) => {
      if (hasOpenModal()) return;
      e.preventDefault();
      if (e.dataTransfer?.types.includes("Files")) {
        dragCounter.current++;
        setIsDragging(true);
      }
    };

    const handleDragOver = (e: DragEvent) => {
      if (hasOpenModal()) return;
      e.preventDefault();
    };

    const handleDragLeave = (e: DragEvent) => {
      if (hasOpenModal()) {
        reset();
        return;
      }
      e.preventDefault();
      dragCounter.current--;
      if (dragCounter.current === 0) setIsDragging(false);
    };

    const handleDrop = (e: DragEvent) => {
      if (hasOpenModal()) {
        reset();
        return;
      }
      e.preventDefault();
      reset();

      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        onFiles(Array.from(e.dataTransfer.files));
      }
    };

    window.addEventListener("dragenter", handleDragEnter);
    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("dragleave", handleDragLeave);
    window.addEventListener("drop", handleDrop);

    return () => {
      reset();
      window.removeEventListener("dragenter", handleDragEnter);
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("dragleave", handleDragLeave);
      window.removeEventListener("drop", handleDrop);
    };
  }, [onFiles]);

  return isDragging;
}
