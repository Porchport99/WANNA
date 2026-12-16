import { WANNA_LOGO_SRC } from '../constants/brand';

interface WannaLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  className?: string;
}

const sizes = {
  sm: { img: 'h-8', text: 'text-lg' },
  md: { img: 'h-12', text: 'text-2xl' },
  lg: { img: 'h-20', text: 'text-4xl' },
};

export default function WannaLogo({ size = 'md', showText = true, className = '' }: WannaLogoProps) {
  const s = sizes[size];
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <img
        src={WANNA_LOGO_SRC}
        alt="WANNA"
        className={`${s.img} w-auto object-contain`}
      />
      {showText && (
        <span className={`font-serif font-bold tracking-[0.2em] text-wanna-gold uppercase ${s.text}`}>
          WANNA
        </span>
      )}
    </div>
  );
}
