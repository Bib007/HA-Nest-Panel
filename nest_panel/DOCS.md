# Nest Panel Beta

Dette er testversionen fra `#preview`. Den almindelige version ligger på hovedgrenen.

Åbn **Nest Panel** i Home Assistants sidepanel. Aktivér genvejen fra appens Info-side, hvis den ikke allerede vises.

- **Panelbygger:** Opret et panel pr. skærm, søg efter felter, og tilføj dem fra søgeresultaterne. Vælg fane, visningsnavn og korttype, og se det samme layout i forhåndsvisningen og på skærmen. Mini-grafer bruger de seneste seks timers registrerede målinger fra numeriske sensorer. Tryk **Forstør graf** for at se klokkeslæt, værdier og enhed. Ved for lidt historik vises værdien stadig. Vælg op til fire kolonner, kortbredder og afstand i **Skærmlayout**. Flyt kort inden for fanerne ved at trække i håndtaget eller bruge pilene. Under **Design i løbet af døgnet** kan du vælge op til fire daglige skift efter skærmens lokale tid. Vælg **Tilføj lysoversigt** for at følge op til 48 lamper på ét kort. Kortet viser antal og navne på de tændte lys og markerer lys uden forbindelse separat.
- **Indstillinger:** Gem skærmadresse, test forbindelsen og vælg den Cast-skærm, du vil sende til. Lokal LAN-visning er slået fra som standard. Se [vejledningen til DashCast](https://github.com/Bib007/HA-Nest-Panel/blob/beta/toggle-style/CAST.md).
- **Ældre opsætning:** Den oprindelige visning ligger under Indstillinger → Ældre opsætning. Den gamle betjeningsnøgle er uændret og deles ikke med lokale skærme. Betjening skal vælges pr. felt og pr. skærm. Cast-valget huskes for det valgte panel og den valgte Cast-skærm i samme browser; for et almindeligt skærmlink skal betjening vælges særskilt.

Eksisterende paneler og entiteter ændres ikke ved indlæsning. Nest Panel ændrer ingen Home Assistant-dashboards.

## Godnat

Vælg lamper under **Panelbygger → Sluk alt**, og tryk **Gem valg for Sluk alt**. Fjern alle valgte lamper for at fjerne knappen. Start Cast igen efter en ændring.

Vælg i Indstillinger, om **Godnat** slukker lamperne fra Sluk alt eller bruger én eksisterende Home Assistant-automation. Skærmen beder om bekræftelse. Aktive automationer kører kun, hvis deres betingelser er opfyldt.

Under **Indstillinger → Automatisk genforbindelse** kan du vælge en stilleperiode og slå genforbindelse til for næste Cast. Den kræver en bekræftet panelvisning og forsøger kun igen, når Home Assistant melder skærmen ledig. Den ændrer ikke lydstyrken. Efter en genstart af appen skal du caste manuelt igen.

**Dæmp lyden, mens panelet åbner** er frivilligt for den valgte Cast-session. Når en ledig skærm, også i Cast-hviletilstand, rapporterer sin lydstyrke og ikke er på lydløs, sænker appen den kort til 5 %. Efter Cast forsøger den at gendanne den tidligere lydstyrke, hvis den ikke er ændret undervejs. Tjek skærmens lydstyrke, hvis appen viser, at den ikke kunne bekræftes.

**Lysgruppe:** Vælg **Tilføj lysgruppe** i panelbyggeren, giv gruppen et navn, og vælg lamper og kontakter. På skærmen viser ét kort samlet status. Tryk på pæren for at tænde gruppen, eller slukke den, når alle lamper er tændt. Det kræver et skærmlink med betjening.

Hvis en gammel DashCast-visning stadig er åben, så vælg skærmen i **Indstillinger** og markér **Luk den eksisterende DashCast-visning, og start dette panel**. Nest Panel gør det kun, når Home Assistant kan genkende DashCast. Andre aktive apps skal lukkes på skærmen.

**Kopiér panel:** Vælg et panel i byggeren, og tryk **Kopiér panel**. Felter, valgte lamper, layout og designskema følger med. Kopien bliver et nyt panel og arver ikke skærmlink, særskilt Sluk alt-opsætning eller Godnat-automation.

**Flyt en opsætning:** Åbn eksport/import i panelbyggeren og kopiér teksten fra det valgte panel. Indsæt den i en installation med import, og gem den nye kladde. Entiteterne skal findes i den anden installation. Skærmadgang, Sluk alt og Godnat følger ikke med. Stabil 0.10.2 har ikke import.

Hvis skærmen stadig viser en fastlåst DashCast-visning, kan du slå **Må lukke en fastlåst DashCast-visning ved genforbindelse** til før næste Cast. Det virker kun, når Home Assistant kan genkende DashCast, og respekterer stilleperioden. **Tjek genforbindelse** viser, om genforbindelsen er aktiv, venter eller har forsøgt igen. Den gælder kun den aktuelle Cast-session og overlever ikke en appgenstart.

**Faner og rækkefølge:** Navngiv og flyt faner. Vælg fane før du tilføjer kort; samme entitet kan bruges på forskellige faner. På en lysoversigt kan du få en advarsel på fanen, når lys er tændt eller ikke svarer.

**Vinduer og døre:** Tilføj en oversigt med dine kontaktsensorer. Vælg *Vis alle binære sensorer*, hvis en dørkontakt mangler enhedsklasse. Åbne og ukendte sensorer tælles hver for sig. **Se detaljer** åbner en kortvisning for både vindues- og lysoversigter.

**Ur og natvisning:** Vælg urtype og nattens tidsrum i panelbyggeren. Om natten viser skærmen kun uret. Tryk for at vise panelet, og brug cirklen i hjørnet til at se tiden tilbage. Tidsrummet følger skærmens lokale ur.

**Nest-forhåndsvisning:** Byggeren gengiver 1024 × 600 skaleret efter den plads, du har. Flyt et kort inden for samme fane ved at trække det direkte i forhåndsvisningen. Slip til venstre eller højre på målkortet for at placere det før eller efter. Pileknapperne i kortlisten virker også.

**Størrelse og tekst:** Åbn et korts størrelsesindstillinger for at vælge bredde, mindstehøjde, tekststørrelse og knapstørrelse. Tomme felter bruger standarden. Kortbredden begrænses til pladsen på skærmen. Ventilatorikonet drejer, når blæseren er tændt, medmindre skærmen foretrækker reduceret bevægelse.

**Niveau:** Betjenbare lys og ventilatorer viser en niveauknap, når Home Assistant melder støtte til lysstyrke eller procenthastighed. Åbn skyderen og tryk **Anvend**. Den bruger samme skærmtilladelse som tænd/sluk.

**Placér Sluk alt eller Godnat:** Vælg en fane, og tryk **Placér Sluk alt** eller **Placér Godnat**. De afløser knappen nederst på skærmen og bruger stadig den eksisterende bekræftelse og det gemte valg af lamper eller automation. Fjern kortet for at få knappen tilbage nederst.

**Godnat i byggeren:** Vælg særskilte lamper, en eksisterende automation eller kun Godnat-visning. Tjek valgte døre og vinduer før bekræftelse. En valgfri besked vises efter bekræftelse, og valgfrit tema gælder til næste planlagte temaskift; uden skema indtil skærmen genåbnes.

**Home Assistant-lysgrupper:** En lysgruppe oprettet som en `light`-hjælper kan vælges som én entitet. Søg efter «lysgruppe», eller brug filteret **Vis kun lysgrupper fra Home Assistant**. Gruppen kan også vælges i lysoversigter og i lampelister. Generelle `group.*`-grupper med blandede enheder behandles ikke som lys.

### Genstart Cast fra Home Assistant

Opret en **Knap** under **Indstillinger → Enheder og tjenester → Hjælpere**.
I Nest Panel vælger du panel og skærm, åbner **Genstart fra Home Assistant**,
finder knaphjælperen og trykker **Cast panel**. Brug derefter knappen i Home
Assistant. Appen tjekker den cirka hvert 15. sekund, efter at skærmen har bekræftet
den første visning. En knap er knyttet til én session; start Cast igen efter en
genstart af appen. Optagede skærme med andre apps, udløbne skærmlinks og en
eventuel stilleperiode respekteres. Tryk under stilleperioden gemmes ikke til senere.
