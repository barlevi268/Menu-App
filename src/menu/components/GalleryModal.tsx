import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import MenuDialog from './MenuDialog';

type Gallery = { name: string; images: string[] };

type GalleryModalProps = {
  gallery: Gallery | null;
  imageIndex: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  onOpenViewer: () => void;
  resolveImage?: (url: string) => string | null;
};

const GalleryModal = ({
  gallery,
  imageIndex,
  onIndexChange,
  onClose,
  onOpenViewer,
  resolveImage,
}: GalleryModalProps) => {
  const [direction, setDirection] = useState(1);
  const dragged = useRef(false);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const resolveSrc = (url: string) => resolveImage?.(url) ?? url;
  const move = (step: number) => {
    if (!gallery || !step) return;
    setDirection(Math.sign(step));
    onIndexChange((imageIndex + step + gallery.images.length) % gallery.images.length);
  };

  return (
    <AnimatePresence mode="wait">
      {gallery && (
        <MenuDialog
          aria-label={gallery.name}
          className="menu-overlay h-full w-full max-h-none max-w-none bg-transparent p-0 backdrop:bg-transparent"
          onCancel={event => { event.preventDefault(); onClose(); }}
          onKeyDown={event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            move(event.key === 'ArrowLeft' ? -1 : 1);
          }}
        >
          <motion.div
            className="menu-backdrop"
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 0.5 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.16 }}
            onClick={onClose}
          />

          <motion.div
            className="fixed max-w-2xl max-h-[95dvh] left-0 right-0 top-1/2 bottom-auto mx-auto bg-white dark:bg-gray-800 rounded-2xl shadow-2xl overflow-y-auto"
            initial={reducedMotion ? false : { y: '-46%', opacity: 0, scale: 0.96 }}
            animate={{ y: '-50%', opacity: 1, scale: 1 }}
            exit={{ opacity: 0, transition: { duration: reducedMotion ? 0 : 0.12 } }}
            transition={{ duration: reducedMotion ? 0 : 0.26, ease: [0.2, 0.9, 0.35, 1.08] }}
          >
            <div className="absolute top-4 right-4 z-20">
              <button
                onClick={onClose}
                aria-label="Close"
                className="p-2 rounded-full bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 motion-safe:transition-colors"
              >
                <X className="w-5 h-5 text-gray-700 dark:text-gray-300" />
              </button>
            </div>

            <div className="space-y-4">
              <h2 className="text-2xl font-bold pt-5 pb-3 text-gray-800 dark:text-gray-100 text-center mb-4">
                {gallery.name}
              </h2>

              <div className="relative w-full px-5 h-[min(60dvh,440px)] bg-gray-100 dark:bg-gray-800 overflow-hidden group">
                <motion.button
                  type="button"
                  aria-label={`Enlarge image ${imageIndex + 1}`}
                  className="relative block w-full h-full cursor-zoom-in"
                  drag={gallery.images.length > 1 ? 'x' : false}
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={reducedMotion ? 0 : 0.2}
                  dragMomentum={false}
                  onPointerDown={() => { dragged.current = false; }}
                  onDragStart={() => { dragged.current = true; }}
                  onDragEnd={(_, { offset, velocity }) => {
                    if (Math.abs(offset.x) > 50 || Math.abs(velocity.x) > 500) {
                      move(offset.x > 0 ? -1 : 1);
                    }
                  }}
                  onClick={event => {
                    if (!dragged.current || event.detail === 0) onOpenViewer();
                  }}
                >
                  <AnimatePresence initial={false}>
                    <motion.img
                      key={imageIndex}
                      src={resolveSrc(gallery.images[imageIndex])}
                      alt=""
                      initial={reducedMotion ? false : { x: direction * 32, opacity: 0 }}
                      animate={{ x: 0, opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: reducedMotion ? 0 : 0.2, ease: 'easeOut' }}
                      className="absolute inset-0 w-full h-full object-contain"
                      draggable={false}
                    />
                  </AnimatePresence>
                </motion.button>

                <button
                  aria-label="Previous image"
                  hidden={gallery.images.length === 1}
                  onClick={() => move(-1)}
                  className="absolute left-8 top-1/2 -translate-y-1/2 z-10 p-2 rounded-full bg-black/50 hover:bg-black/70 motion-safe:transition-colors"
                >
                  <ChevronLeft className="w-6 h-6 text-white" />
                </button>

                <button
                  aria-label="Next image"
                  hidden={gallery.images.length === 1}
                  onClick={() => move(1)}
                  className="absolute right-8 top-1/2 -translate-y-1/2 z-10 p-2 rounded-full bg-black/50 hover:bg-black/70 motion-safe:transition-colors"
                >
                  <ChevronRight className="w-6 h-6 text-white" />
                </button>
              </div>

              <div role="status" className="text-center text-sm text-gray-600 dark:text-gray-400">
                {imageIndex + 1} / {gallery.images.length}
              </div>

              {gallery.images.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-4">
                  {gallery.images.map((image, index) => (
                    <button
                      key={image}
                      aria-current={index === imageIndex || undefined}
                      onClick={() => move(index - imageIndex)}
                      className={`flex-shrink-0 w-16 h-16 rounded-lg overflow-hidden border-2 motion-safe:transition-colors ${
                        index === imageIndex
                          ? 'menu-accent-border'
                          : 'border-gray-300 dark:border-gray-600'
                      }`}
                    >
                      <img
                        src={resolveSrc(image)}
                        alt={`Thumbnail ${index + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </MenuDialog>
      )}
    </AnimatePresence>
  );
};

export default GalleryModal;
