import type { LessonTheme } from './ThemeBackdrop';

interface ThemeOrnamentsProps {
  theme: LessonTheme;
  placement?: 'backdrop' | 'path' | 'camera';
  className?: string;
}

const komloyImg = '/refphoto/komloy.png';
const krathongImg = '/refphoto/krathong.png';
const kanImg = '/refphoto/kan.png';
const watergunImg = '/refphoto/watergun.png';

export default function ThemeOrnaments({
  theme,
  placement = 'backdrop',
  className = '',
}: ThemeOrnamentsProps) {
  return (
    <div
      className={`wanna-theme-ornaments wanna-theme-ornaments--${placement} wanna-theme-ornaments--${theme} ${className}`}
      aria-hidden="true"
    >
      {(theme === 'loykratong' || theme === 'mixed') && (
        <>
          <img
            src={komloyImg}
            alt=""
            className="wanna-theme-ornament wanna-theme-ornament--lantern"
            draggable={false}
          />
          <img
            src={krathongImg}
            alt=""
            className="wanna-theme-ornament wanna-theme-ornament--krathong"
            draggable={false}
          />
        </>
      )}

      {(theme === 'songkran' || theme === 'mixed') && (
        <>
          <img
            src={kanImg}
            alt=""
            className="wanna-theme-ornament wanna-theme-ornament--bowl"
            draggable={false}
          />
          <img
            src={watergunImg}
            alt=""
            className="wanna-theme-ornament wanna-theme-ornament--watergun"
            draggable={false}
          />
        </>
      )}
    </div>
  );
}
