export type LessonTheme = 'loykratong' | 'songkran' | 'mixed';

interface ThemeBackdropProps {
  theme: LessonTheme;
  dim?: 'soft' | 'strong';
}

const LOY_KRATHONG_BACKGROUND = '/study/dusk.svg';
const SONGKRAN_BACKGROUND = '/study/tide.svg';

export default function ThemeBackdrop({ theme, dim = 'strong' }: ThemeBackdropProps) {
  const overlayClass = dim === 'strong' ? 'bg-[#070914]/52' : 'bg-[#070914]/30';
  const colorWashClass = theme === 'loykratong'
    ? 'bg-[radial-gradient(circle_at_16%_10%,rgba(250,204,92,0.32),transparent_36%),radial-gradient(circle_at_82%_82%,rgba(56,189,248,0.24),transparent_38%),radial-gradient(circle_at_52%_28%,rgba(139,92,246,0.2),transparent_34%),linear-gradient(180deg,rgba(255,250,232,0.14),transparent_48%,rgba(45,42,74,0.2))]'
    : theme === 'songkran'
      ? 'bg-[radial-gradient(circle_at_14%_14%,rgba(56,189,248,0.38),transparent_38%),radial-gradient(circle_at_86%_76%,rgba(250,204,92,0.26),transparent_38%),radial-gradient(circle_at_58%_18%,rgba(255,255,255,0.16),transparent_28%),linear-gradient(180deg,rgba(232,251,255,0.15),transparent_48%,rgba(30,64,175,0.18))]'
      : 'bg-[radial-gradient(circle_at_12%_14%,rgba(250,204,92,0.28),transparent_36%),radial-gradient(circle_at_88%_72%,rgba(56,189,248,0.34),transparent_38%),radial-gradient(circle_at_50%_12%,rgba(139,92,246,0.2),transparent_32%),linear-gradient(180deg,rgba(255,255,255,0.12),transparent_48%,rgba(45,42,74,0.2))]';

  return (
    <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
      {theme === 'mixed' ? (
        <>
          <div
            className="absolute inset-y-0 left-0 w-1/2 scale-[1.025] bg-cover bg-center opacity-[0.62] brightness-110 saturate-110"
            style={{ backgroundImage: `url(${LOY_KRATHONG_BACKGROUND})` }}
          />
          <div
            className="absolute inset-y-0 right-0 w-1/2 scale-[1.025] bg-cover bg-center opacity-[0.62] brightness-110 saturate-110"
            style={{ backgroundImage: `url(${SONGKRAN_BACKGROUND})` }}
          />
        </>
      ) : (
        <div
          className="absolute inset-0 scale-[1.025] bg-cover bg-center opacity-[0.62] brightness-110 saturate-110"
          style={{
            backgroundImage: `url(${theme === 'loykratong' ? LOY_KRATHONG_BACKGROUND : SONGKRAN_BACKGROUND})`,
          }}
        />
      )}
      <div className={`absolute inset-0 ${overlayClass}`} />
      <div className={`absolute inset-0 ${colorWashClass}`} />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_48%,rgba(2,3,12,0.12)_100%)]" />
    </div>
  );
}
