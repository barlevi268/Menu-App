import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from 'react';

// Let the browser restore focus when a sheet or a nested photo viewer unmounts.
export default function MenuDialog(props: ComponentPropsWithoutRef<'dialog'>) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return <dialog {...props} ref={ref} />;
}
