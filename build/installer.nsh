; Custom wizard text for the Fox Music installer (included by electron-builder).
!macro customHeader
  !define MUI_WELCOMEPAGE_TITLE "Welcome to Fox Music"
  !define MUI_WELCOMEPAGE_TEXT "Your songs, your YouTube, synced lyrics and a tiny mini player - all in one place.$\r$\n$\r$\nThis wizard will install Fox Music on your computer. Close other apps if you like, then click Next."
  !define MUI_FINISHPAGE_TITLE "Fox Music is ready"
  !define MUI_FINISHPAGE_TEXT "Installed. Open it, press L for full-screen lyrics and enjoy the music.$\r$\n$\r$\nMade with love by Ashborn."
  !define MUI_FINISHPAGE_LINK "Join the Fox Music Discord"
  !define MUI_FINISHPAGE_LINK_LOCATION "https://discord.gg/weRFDT6Ppf"
  !define MUI_DIRECTORYPAGE_TEXT_TOP "Fox Music will be installed in the folder below. Click Install to continue, or Browse to pick another folder."
!macroend
BrandingText "Fox Music - by Ashborn"
