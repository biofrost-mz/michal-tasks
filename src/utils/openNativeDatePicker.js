// Invoke the native calendar during a trusted click; unsupported browsers
// still use their built-in date input interaction.
export function openNativeDatePicker(event) {
  try {
    event.currentTarget.showPicker?.();
  } catch {
    // The browser may restrict programmatic picker opening.
  }
}
