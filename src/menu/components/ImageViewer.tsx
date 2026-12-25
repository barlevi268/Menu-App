import React, { useState } from 'react';
import { X } from 'lucide-react';
import MenuDialog from './MenuDialog';
import './ImageViewer.css';

type ImageViewerProps = {
  src: string;
  label: string;
  onClose: () => void;
};

const ImageViewer = ({ src, label, onClose }: ImageViewerProps) => {
  const [scale, setScale] = useState(1);
  const [initialTouchDistance, setInitialTouchDistance] = useState<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const distance = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      setInitialTouchDistance(distance);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && initialTouchDistance) {
      const distance = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const newScale = Math.min(Math.max(scale * (distance / initialTouchDistance), 1), 4);
      setScale(newScale);
      setInitialTouchDistance(distance);
    }
  };

  const handleTouchEnd = () => {
    setInitialTouchDistance(null);
  };

  return (
    <MenuDialog
      aria-label={label}
      className="menu-image-viewer fixed inset-0 h-full w-full max-h-full max-w-full overflow-hidden bg-black p-0"
      onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}
      onCancel={event => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="absolute top-4 right-4 z-[61]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close image"
          className="p-2 rounded-full bg-white/10 hover:bg-white/20 motion-safe:transition-colors"
        >
          <X className="w-6 h-6 text-white" />
        </button>
      </div>
      <div
        className="w-full h-full flex items-center justify-center overflow-hidden touch-none"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        <img
          src={src}
          alt="Full size view"
          className="max-w-full max-h-full object-contain"
          style={{ transform: `scale(${scale})` }}
        />
      </div>
    </MenuDialog>
  );
};

export default ImageViewer;
