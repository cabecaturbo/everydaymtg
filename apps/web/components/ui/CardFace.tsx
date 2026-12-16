"use client";

import { useState } from "react";
import { ManaCost } from "./ManaCost";

export interface CardFaceProps {
  name: string;
  imageUrl?: string;
  manaCost?: string;
  typeLine?: string;
  oracleText?: string;
  power?: string;
  toughness?: string;
  className?: string;
  /** Hide everything but the name strip when the card is drawn small. */
  compact?: boolean;
}

/**
 * A card at its true 63×88 proportions. Shows Scryfall's image untouched; if
 * the image can't load, draws a readable text frame instead of a broken image.
 */
export function CardFace({ name, imageUrl, manaCost, typeLine, oracleText, power, toughness, className = "", compact }: CardFaceProps) {
  const [failed, setFailed] = useState(!imageUrl);
  return (
    <div className={`relative aspect-[63/88] overflow-hidden rounded-card bg-walnut-deep shadow-card ${className}`}>
      {!failed && imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt={name}
          loading="lazy"
          draggable={false}
          onError={() => setFailed(true)}
          className="h-full w-full select-none object-cover"
        />
      ) : (
        <div className="flex h-full flex-col border-[3px] border-black/70 bg-gradient-to-b from-[#3b332b] to-[#231c16] p-[6%] text-left">
          <div className="flex items-start justify-between gap-1 rounded-sm bg-parchment/90 px-1.5 py-1 text-walnut-deep">
            <span className={`font-body font-bold leading-tight ${compact ? "text-[0.6rem]" : "text-[0.72rem]"}`}>{name}</span>
            {!compact && <ManaCost cost={manaCost} />}
          </div>
          {!compact && (
            <>
              <div className="mt-[6%] flex-1 rounded-sm bg-felt-light/60" />
              {typeLine && (
                <div className="mt-[4%] rounded-sm bg-parchment/80 px-1.5 py-0.5 text-[0.6rem] font-bold text-walnut-deep">{typeLine}</div>
              )}
              {oracleText && (
                <div className="mt-[3%] line-clamp-4 rounded-sm bg-parchment/70 px-1.5 py-1 text-[0.6rem] leading-snug text-walnut-deep">
                  {oracleText}
                </div>
              )}
            </>
          )}
          {power !== undefined && toughness !== undefined && (
            <div className="absolute bottom-[3%] right-[5%] rounded-sm bg-parchment px-1 text-[0.65rem] font-bold text-walnut-deep">
              {power}/{toughness}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
