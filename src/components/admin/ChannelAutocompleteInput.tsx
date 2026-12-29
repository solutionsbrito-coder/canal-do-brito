import { useId, useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import type { ChannelMapping } from "@/hooks/useChannelMappings";
import {
  applyChannelSuggestion,
  buildChannelSuggestions,
  currentChannelToken,
} from "@/components/admin/adminGamesBulk";

/**
 * Campo de canais (lista separada por vírgula) com autocomplete dos canais
 * cadastrados + aliases. Sugestão entra com o nome OFICIAL; texto livre
 * continua permitido — nada aqui bloqueia salvar um canal não cadastrado.
 */
export const ChannelAutocompleteInput = ({
  value,
  onChange,
  mappings,
  placeholder,
  ariaLabel,
  maxLength,
}: {
  value: string;
  onChange: (value: string) => void;
  mappings?: Map<string, ChannelMapping> | null;
  placeholder?: string;
  ariaLabel?: string;
  maxLength?: number;
}) => {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);

  const { token } = currentChannelToken(value);
  const chosen = useMemo(
    () =>
      value
        .split(",")
        .slice(0, -1)
        .map((c) => c.trim())
        .filter(Boolean),
    [value],
  );
  const suggestions = useMemo(
    () => (open ? buildChannelSuggestions(mappings, token, chosen) : []),
    [open, mappings, token, chosen],
  );
  const showList = open && suggestions.length > 0;

  const pick = (name: string) => {
    onChange(applyChannelSuggestion(value, name));
    setHighlight(0);
    inputRef.current?.focus();
  };

  return (
    <div className="relative">
      <Input
        ref={inputRef}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-label={ariaLabel}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        className="h-11 text-sm"
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setHighlight(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!showList) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHighlight((h) => Math.min(h + 1, suggestions.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlight((h) => Math.max(h - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            const s = suggestions[highlight];
            if (s) pick(s.name);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Canais cadastrados"
          className="absolute left-0 right-0 top-full z-[110] mt-1 max-h-64 overflow-y-auto rounded-xl border border-white/[0.1] bg-popover p-1 shadow-xl"
        >
          {suggestions.map((s, i) => (
            <li key={s.name} role="option" aria-selected={i === highlight}>
              <button
                type="button"
                // mousedown antes do blur fechar a lista
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(s.name);
                }}
                onMouseEnter={() => setHighlight(i)}
                className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm ${
                  i === highlight ? "bg-primary/15 text-foreground" : "text-muted-foreground"
                }`}
              >
                <span className="font-semibold text-foreground">📺 {s.name}</span>
                {s.matchedAlias && (
                  <span className="text-[11px] text-muted-foreground">alias: {s.matchedAlias}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
