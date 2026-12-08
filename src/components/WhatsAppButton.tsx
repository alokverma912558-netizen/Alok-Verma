import React from 'react';
import { MessageCircle } from 'lucide-react';
import { DEFAULT_WHATSAPP_NUMBER } from '../constants/assets';

interface WhatsAppButtonProps {
  whatsapp?: string;
  message?: string;
  offsetForAi?: boolean;
}

export const WhatsAppButton: React.FC<WhatsAppButtonProps> = ({
  whatsapp = DEFAULT_WHATSAPP_NUMBER,
  message = 'Hello Spicy Bite Restaurant (Gopiganj), I would like to place an order.',
  offsetForAi = true,
}) => {
  const digits = whatsapp.replace(/[^0-9]/g, '') || DEFAULT_WHATSAPP_NUMBER;
  const href = `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`fixed z-40 inline-flex items-center gap-2 rounded-full bg-emerald-600 text-white px-4 py-3 text-xs font-semibold shadow-lg hover:bg-emerald-700 transition-transform active:scale-95 no-print ${
        offsetForAi ? 'bottom-[70px] right-5' : 'bottom-5 right-5'
      }`}
      aria-label="Order on WhatsApp +91 8400705030"
    >
      <MessageCircle className="w-4 h-4" />
      <span>WhatsApp Order</span>
    </a>
  );
};
