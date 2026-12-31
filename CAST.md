# Nest Panel: lokal skærm og DashCast

**Indstillinger** styrer casting. **Panelbygger** styrer, hvad skærmen viser.

1. Aktivér `lan_display` i appens konfiguration i Home Assistant. Under **Netværk** vælger du en værtsport til `8100/tcp`. Gem og genstart appen.
2. Åbn **Nest Panel → Indstillinger**, indtast Home Assistants private IPv4-adresse og den valgte værtsport, og gem. **Test skærmport i ny fane** skal vise, at porten svarer. Hvis den ikke svarer, kontrollér adressen og porten inden casting.
3. Vælg et gemt panel. **Opret skærmlink → Åbn panelet i ny fane** tester det faktiske panel via det lokale link.
4. Til Nest Hub: Tryk **Find skærme**. Skærmvalget åbner først, når mindst én ledig skærm er indlæst. Vælg en ledig skærm, og tryk **Cast panel**. Brug [Home Assistants Google Cast-integration](https://www.home-assistant.io/integrations/cast/) og [DashCast](https://github.com/AlexxIT/DashCast). Du skal ikke registrere en modtager hos Google.

## Hvis Nest Hub kun viser DashCast-logoet eller ikke reagerer på tryk

- Hvis skærmporten eller det lokale link heller ikke åbner på din telefon, er det ikke bekræftet, at skærmen kan nå appen. Brug et betroet lokalnet og den samme korrekte adresse.
- Hvis det lokale panel åbner i browseren, så afslut den gamle DashCast-session. Under **Indstillinger** kan du vælge **Åbn siden direkte på skærmen**. Det bruger DashCasts alternative visning i stedet for den normale indlejring. Brug også direkte visning, hvis panelet vises, men lysknappen ikke reagerer på touch. Vælg så den ledige skærm igen. Appen forsøger aldrig automatisk at tage skærmen tilbage.
- Et pling er kun tegn på, at modtageren startede. Status i indstillingerne skelner mellem modtaget skærmside, hentede paneldata og bekræftet visning.

Når panelet vises, kan du lukke byggeren. **Luk skærmlink** tilbagekalder adgangen og rydder panelet ved næste opdatering; stop selve Cast-sessionen i Google Home. Linket udløber efter 24 timer og ved genstart, sletning eller ændring af panelet. Et nyt link til samme panel erstatter det gamle.

HTTP er ukrypteret. Brug ikke følsomme værdier, gæstenet, port forwarding eller en offentlig proxy. Kun de valgte paneldata kan vises; administrationen forbliver bag Ingress. Den alternative Cast-visning skal stadig afprøves på fysisk Nest Hub.

## Betjen lys og trykknapper fra skærmen

1. Vælg et understøttet felt i **Panelbygger**. Sæt korttypen til **Tænd / sluk** for lys, kontakter, ventilatorer eller tænd/sluk-hjælpere, eller **Trykknap** for knapper og knaphjælpere. Gem.
2. Vælg samme panel i **Indstillinger**. Vælg en Cast-skærm, markér **Tillad betjening fra denne skærm**, og start Cast. Den aktuelle browser husker dit valg for netop panelet og skærmen. Ved almindelige skærmlinks skal du i stedet vælge **Tillad betjening via skærmlink** for det enkelte nye link. Uden markering kan skærmen kun vise data.
3. Fjern adgangen igen med **Luk skærmlink**. Opret et nyt link, hvis du ændrer panelet, genstarter appen, eller linket udløber.

Åbn ikke betjeningslinks på et gæstenet, og del dem ikke. HTTP er ikke krypteret. Brug kun enheder, du vil kunne styre fra netværket; en trykknap kan udløse en eksisterende Home Assistant-automation. Skærmen får kun adgang til at betjene de valgte kort, ikke andre enheder eller Home Assistant-administrationen. Betjening på en fysisk Nest Hub er endnu ikke verificeret.
