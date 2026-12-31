# Cast fra et gemt panel · eksperimentel v0.5.0

Appens **Panelbygger → Cast et gemt panel** kobler et valgt panel til en separat HTTPS-afsender. Administratorfladen forbliver bag Home Assistant Ingress; Cast-komponenterne åbner ingen ny port på HAOS.

## Engangsopsætning for en test

1. Host kun mappen `cast_receiver/` som statiske HTTPS-filer på en vært, du stoler på. Der er ikke noget Home Assistant-API eller nogen husdata i mappen.
2. Registrér `cast.html` som **Custom Receiver** i [Google Cast Developer Console](https://developers.google.com/cast/docs/registration) og registrér din testskærm. Gem Receiver ID'et. Test først med fiktive data. Denne kode har ikke en forhåndsregistreret Receiver ID og er ikke afprøvet på en fysisk skærm endnu.
3. Åbn `sender.html` direkte for at afprøve en demo med fiktive data; brug Cast i en understøttet desktopbrowser. Vælg kun den skærm, du faktisk vil afbryde.
4. For live visning: gem et panel, indtast HTTPS-adressen til din `sender.html` i Panelbygger, og åbn afsenderen. Indtast Receiver ID og vælg skærmen der. Hold begge faner åbne. Stop i appen eller ved at lukke forbindelsen i browserens Cast-menu.

Browseren udveksler kun det valgte panels visningsdata med den betroede afsender efter skærmvalg. Den sender ikke HA-inlogning, tokens, stier fra Ingress eller entitets-ID'er. Viser værdierne følsomme oplysninger, så opret et særskilt panel uden dem. Der er ingen styring af enheder fra Cast, ingen automatisk genstart og ingen offentliggørelse af display-API'et.

Receiveren kvitterer for hver visning og fjerner indholdet ved afbrydelse eller efter 45 sekunder uden en gyldig opdatering. Senderen starter aldrig cast automatisk. Til produktion mangler en registreret standardreceiver og fysisk afprøvning, herunder tabte forbindelser og skærme, der er optaget af anden afspilning.
