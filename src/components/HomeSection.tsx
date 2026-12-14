import React, { useState } from 'react';
import { SINGAPORE_IMAGE } from '../data/destinations';

export const HomeSection: React.FC = () => {
  const [imgError, setImgError] = useState(false);

  return (
    <section id="home" className="mx-auto max-w-[1280px] px-6 py-10">
      <div className="aspect-[16/9] max-h-[560px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
        {!imgError ? (
          <img
            src={SINGAPORE_IMAGE}
            alt="Marina Bay waterfront skyline in Singapore"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-slate-800 to-slate-950" />
        )}
      </div>
    </section>
  );
};
