Improve accessibility of the champion type-ahead in src/web/components/ChampionPicker.tsx and the Live Ledger
form in src/web/pages/Ledger.tsx. Implement the WAI-ARIA combobox pattern (role=combobox, aria-expanded,
aria-controls, aria-activedescendant, listbox options with role=option and aria-disabled for burned/in-use
champions). Add ArrowUp/ArrowDown navigation that skips disabled options, Enter to select, Escape to close, and keep
Tab order TOP→SUPPORT for Team A then Team B. Connect per-picker validation errors with aria-describedby and add an
aria-live="polite" region that announces errors after "Record game". Keep the current visual design and do not
change src/core.
