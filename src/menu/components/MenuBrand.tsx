import { useState, type ReactNode, type Ref } from 'react';

type MenuBrandProps = {
  name: string | null;
  logo: string | null;
  cover: string | null;
  headerRef?: Ref<HTMLElement>;
  children?: ReactNode;
};

export default function MenuBrand({ name, logo, cover, headerRef, children }: MenuBrandProps) {
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const [failedCover, setFailedCover] = useState<string | null>(null);
  const visibleLogo = logo && logo !== failedLogo;
  const visibleCover = cover && cover !== failedCover;
  const brandName = name || 'Menu';

  return (
    <header ref={headerRef} className="menu-brand" data-cover={visibleCover ? 'true' : undefined}>
      {visibleCover && (
        <img className="menu-brand-cover" key={cover} src={cover} alt=""
          onError={() => setFailedCover(cover)} />
      )}
      <div className="menu-brand-content">
        <h1 className="menu-brand-name">
          {visibleLogo ? (
            <img className="menu-brand-logo" key={logo} src={logo} alt={brandName}
              onError={() => setFailedLogo(logo)} />
          ) : brandName}
        </h1>
        {children}
      </div>
    </header>
  );
}
