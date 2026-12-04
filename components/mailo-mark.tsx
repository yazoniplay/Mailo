"use client";

export default function MailoMark({ size = 30, className = "" }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 40 40" fill="none" role="img" aria-label="Mailo">
      <defs>
        <linearGradient id="mailo-mark-fill" x1="5" y1="4" x2="35" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2CC8B6" />
          <stop offset="1" stopColor="#327FA0" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="13" fill="#102D35" />
      <path d="M9 14.2C9 12.43 10.43 11 12.2 11h15.6c1.77 0 3.2 1.43 3.2 3.2v11.6c0 1.77-1.43 3.2-3.2 3.2H12.2C10.43 29 9 27.57 9 25.8V14.2Z" stroke="url(#mailo-mark-fill)" strokeWidth="2.1" />
      <path d="m10.5 13 9.5 8 9.5-8" stroke="url(#mailo-mark-fill)" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m29.8 7.1.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9.9-2.2Z" fill="#B5F4E8" />
    </svg>
  );
}
