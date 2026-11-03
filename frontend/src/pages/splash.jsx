import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import PulseMark from '../components/PulseMark';

export default function Splash() {
  const navigate = useNavigate();

  useEffect(() => {
    const timer = setTimeout(() => {
      navigate('/login', { replace: true });
    }, 1200);
    return () => clearTimeout(timer);
  }, [navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-base">
      <div className="flex flex-col items-center gap-3 animate-pulse">
        <PulseMark size={56} />
        <span className="font-display font-semibold text-2xl text-text">PulseBoard</span>
      </div>
    </div>
  );
}