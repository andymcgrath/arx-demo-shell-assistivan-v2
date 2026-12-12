import { useState } from "react";
import { useNavigate } from "@/lib/portalRouter";
import { useWorkflowDispatch } from "@/engine/WorkflowProvider";
import { Smartphone } from "lucide-react";
import TwoFactorShell from "./TwoFactorShell";

/** Shows the digits as the patient types: 5 is "5", 5551234 is "(555) 123-4", 5551234567 is "(555) 123-4567". */
export function formatPhoneDisplay(rawDigits: string): string {
  if (rawDigits.length <= 3) return rawDigits;
  if (rawDigits.length <= 6) return `(${rawDigits.slice(0, 3)}) ${rawDigits.slice(3)}`;
  return `(${rawDigits.slice(0, 3)}) ${rawDigits.slice(3, 6)}-${rawDigits.slice(6, 10)}`;
}

/**
 * Patient-view phone entry: the first identity check, reached from the text message. The client drives this view alone, so
 * it asks for a phone number the client can type (any valid 10-digit number, since this is a demo and nothing is looked up).
 * The default screen asks for the last four digits of the number on file, which only a presenter can answer. Same event
 * (VERIFY_SMS) and the same next screen as the default, in the shared two-factor frame.
 */
export default function PhoneVerification() {
  const navigate = useNavigate();
  const dispatch = useWorkflowDispatch();

  const [rawDigits, setRawDigits] = useState("");
  const [focused, setFocused] = useState(false);

  const isValid = rawDigits.length === 10;
  const lifted = focused || rawDigits.length > 0;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setRawDigits(e.target.value.replace(/\D/g, "").slice(0, 10));
  };

  const handleSubmit = () => {
    if (!isValid) return;
    dispatch("VERIFY_SMS", { portal: "patient" });
    navigate("/otp-verification");
  };

  return (
    <TwoFactorShell
      icon={<Smartphone className="w-5 h-5" aria-hidden="true" />}
      title="What is your phone number?"
      description={
        <>
          Your mobile phone number is required to <span className="font-semibold text-arx-slate">verify your account</span>.
          We'll text you a one-time code to continue.
        </>
      }
      backTo="/sms-message"
    >
      <div className="max-w-sm mx-auto">
        <div className="relative mb-8">
          <span
            className={`absolute left-4 px-1 bg-arx-white transition-all pointer-events-none font-medium -translate-y-1/2 ${lifted ? "top-0 text-[11px]" : "top-1/2 text-[15px]"} ${focused ? "text-arx-primary" : "text-arx-inactive"}`}
          >
            Phone number*
          </span>
          <input
            type="tel"
            inputMode="numeric"
            value={formatPhoneDisplay(rawDigits)}
            onChange={handleChange}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
            aria-label="Phone number"
            className={`w-full px-4 pt-4 pb-3 rounded-lg text-base text-arx-slate bg-arx-white outline-none transition-colors border-[1.5px] ${focused ? "border-arx-primary" : "border-arx-borders"}`}
          />
        </div>

        <button
          onClick={handleSubmit}
          disabled={!isValid}
          className={`w-full font-semibold py-4 rounded-full transition-colors ${
            isValid ? "bg-arx-action text-arx-on-action hover:bg-arx-action-hover" : "bg-arx-borders text-arx-inactive cursor-not-allowed"
          }`}
        >
          Get verification code
        </button>
      </div>
    </TwoFactorShell>
  );
}
