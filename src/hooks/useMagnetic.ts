import { useState, useRef, type MouseEvent } from 'react';

export function useMagnetic(strength = 0.25) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isTouchDevice] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(pointer: coarse)').matches : false
  );

  const handleMouseMove = (e: MouseEvent<HTMLButtonElement>) => {
    if (isTouchDevice || !ref.current) return;

    const rect = ref.current.getBoundingClientRect();
    const x = e.clientX - (rect.left + rect.width / 2);
    const y = e.clientY - (rect.top + rect.height / 2);

    setPosition({ x: x * strength, y: y * strength });
  };

  const handleMouseLeave = () => {
    setPosition({ x: 0, y: 0 });
  };

  const magneticStyle = isTouchDevice
    ? {}
    : {
        transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
        transition: position.x === 0 ? 'transform 0.4s cubic-bezier(0.2, 0.9, 0.3, 1.2)' : 'transform 0.1s ease-out',
      };

  return {
    ref,
    magneticStyle,
    handleMouseMove,
    handleMouseLeave,
  };
}
