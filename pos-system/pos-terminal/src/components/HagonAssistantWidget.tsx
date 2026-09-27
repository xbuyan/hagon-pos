import { useState } from "react";
import { Bot } from "lucide-react";
import HagonAssistantDrawer from "./HagonAssistantDrawer";

export default function HagonAssistantWidget() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="assistant-fab no-print"
        onClick={() => setIsOpen(true)}
        aria-label="Open Hagon assistant"
        title="Open Hagon assistant"
      >
        <Bot size={22} />
      </button>
      <HagonAssistantDrawer isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </>
  );
}
