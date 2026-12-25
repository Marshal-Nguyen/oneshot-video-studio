import React from "react";
import type { ProjectDto } from "../lib/api";

export const ClaudeBrandIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 2.5C12.5 7.4 16.6 11.5 21.5 12C16.6 12.5 12.5 16.6 12 21.5C11.5 16.6 7.4 12.5 2.5 12C7.4 11.5 11.5 7.4 12 2.5Z"
      fill="url(#claudeGrad)"
    />
    <defs>
      <linearGradient id="claudeGrad" x1="3" y1="3" x2="21" y2="21">
        <stop offset="0%" stopColor="#8B5CF6" />
        <stop offset="100%" stopColor="#6366F1" />
      </linearGradient>
    </defs>
  </svg>
);

export const GeminiBrandIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 2C12.8 7.5 16.5 11.2 22 12C16.5 12.8 12.8 16.5 12 22C11.2 16.5 7.5 12.8 2 12C7.5 11.2 11.2 7.5 12 2Z"
      fill="url(#geminiGrad)"
    />
    <defs>
      <linearGradient id="geminiGrad" x1="2" y1="2" x2="22" y2="22">
        <stop offset="0%" stopColor="#3B82F6" />
        <stop offset="50%" stopColor="#8B5CF6" />
        <stop offset="100%" stopColor="#EC4899" />
      </linearGradient>
    </defs>
  </svg>
);

export const ChatGptBrandIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="9.5" stroke="#10B981" strokeWidth="1.6" strokeOpacity="0.35" />
    <path
      d="M12 5.2L17.9 8.6V15.4L12 18.8L6.1 15.4V8.6L12 5.2Z"
      stroke="#059669"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="12" r="2.6" fill="#10B981" />
  </svg>
);

export const StudioClientBadge: React.FC<{ client: ProjectDto["clientTag"] }> = ({ client }) => {
  if (client === "claude") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-[#4C1D95] dark:text-[#DDD6FE]">
        <ClaudeBrandIcon className="w-4 h-4" />
        Claude
      </span>
    );
  }
  if (client === "gemini") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-[#1E3A8A] dark:text-[#BAE6FD]">
        <GeminiBrandIcon className="w-4 h-4" />
        Gemini
      </span>
    );
  }
  if (client === "chatgpt") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-[#065F46] dark:text-[#A7F3D0]">
        <ChatGptBrandIcon className="w-4 h-4" />
        ChatGPT
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-[#4338CA] dark:text-[#C7D2FE]">
      <span className="w-3.5 h-3.5 rounded-full bg-gradient-to-br from-[#5B4CF5] to-[#7C3AED] inline-block" />
      {client === "cli" ? "Studio CLI" : "Studio UI"}
    </span>
  );
};
