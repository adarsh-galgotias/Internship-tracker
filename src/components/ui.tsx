import React from "react";

export function Input({
  label,
  error,
  suffix,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
  suffix?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col w-full relative">
      {label && (
        <label className="text-sm font-semibold text-gray-800 mb-1">
          {label}
        </label>
      )}
      <div className="relative w-full">
        <input
          className={`w-full bg-white border ${error ? "border-red-500 rounded-b-none" : "border-gray-300 rounded-md"} ${suffix ? "pr-10" : "pr-4"} pl-4 py-2.5 text-sm outline-none focus:border-[#B21B1C] focus:ring-1 focus:ring-[#B21B1C] disabled:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-75 transition-all`}
          {...props}
        />
        {suffix && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center justify-center">
            {suffix}
          </div>
        )}
      </div>
      {error && (
        <span className="text-[11px] text-white bg-red-500 px-2 py-0.5 rounded-b-md absolute -bottom-5 left-0 z-10 shadow-sm">
          {error}
        </span>
      )}
    </div>
  );
}

export function Select({
  label,
  error,
  options,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
  error?: string;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="flex flex-col w-full relative">
      {label && (
        <label className="text-sm font-semibold text-gray-800 mb-1">
          {label}
        </label>
      )}
      <select
        className={`w-full bg-white border ${error ? "border-red-500 rounded-b-none" : "border-gray-300 rounded-md"} px-4 py-2.5 text-sm outline-none focus:border-[#B21B1C] focus:ring-1 focus:ring-[#B21B1C] disabled:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-75 transition-all cursor-pointer`}
        {...props}
      >
        <option value="" disabled>
          Select an option
        </option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error && (
        <span className="text-[11px] text-white bg-red-500 px-2 py-0.5 rounded-b-md absolute -bottom-5 left-0 z-10 shadow-sm">
          {error}
        </span>
      )}
    </div>
  );
}

export function Button({
  children,
  variant = "primary",
  className = "",
  isLoading = false,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "danger";
  isLoading?: boolean;
}) {
  const base =
    "inline-flex items-center justify-center transition-all focus-visible:outline-none disabled:pointer-events-none disabled:opacity-75 cursor-pointer rounded-md shadow-sm relative overflow-hidden";
  const variants = {
    primary:
      "px-6 py-2.5 bg-[#B21B1C] text-white text-sm font-semibold hover:bg-[#8F1215]",
    secondary:
      "px-6 py-2.5 bg-gray-100 border border-gray-300 text-gray-800 text-sm font-semibold hover:bg-gray-200 shadow-none",
    outline:
      "px-6 py-2.5 border border-[#B21B1C] text-[#B21B1C] text-sm font-semibold hover:bg-[#B21B1C] hover:text-white shadow-none",
    danger:
      "px-6 py-2.5 bg-red-600 text-white text-sm font-semibold hover:bg-red-700",
  };

  return (
    <button
      className={`${base} ${variants[variant]} ${isLoading ? "bg-opacity-80 !bg-gray-600 !border-gray-600 !text-white" : ""} ${className}`}
      disabled={isLoading || props.disabled}
      {...props}
    >
      {isLoading ? (
        <span className="flex items-center gap-2">
          <svg
            className="animate-spin h-4 w-4 text-white"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            ></circle>
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            ></path>
          </svg>
          Loading...
        </span>
      ) : (
        children
      )}
    </button>
  );
}
