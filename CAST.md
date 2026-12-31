# Skærmvisning på lokalnettet

Denne kandidat bruger DashCast til at åbne skærmlink på Nest Hub. Du skal ikke registrere din egen modtager hos Google. Nest Panel starter endnu ikke cast selv.

1. Åbn **Nest Panel → Konfiguration** i Home Assistant. Slå **lan_display** til og tildel **8100/tcp** en værtsport under **Netværk**. Gem og genstart appen.
2. Gem et panel i **Panelbygger**. Brug kun felter, der må ses på en fælles skærm.
3. Under **Lokalt skærmlink**, indtast Home Assistants private IPv4-adresse og den tildelte værtsport. Vælg **Opret skærmlink**.
4. Afprøv linket først på en enhed på samme netværk. For Nest Hub kan en eksisterende [DashCast-integration](https://github.com/AlexxIT/DashCast) åbne linket via `dash_cast.load_url` på den valgte, ledige skærm. Start med `force: false`. Appen kvitterer først, når en klient har vist indholdet. En kvittering identificerer ikke den fysiske skærm.
5. Fanen med panelbyggeren må nu lukkes. Vælg **Luk skærmlink** for at trække adgangen tilbage. Skærmen fjerner indholdet ved næste opdatering; stop selve cast-sessionen separat i Google Home. Linket udløber efter 24 timer eller ved genstart, sletning eller ændring af panelet. Et nyt link til samme panel erstatter det gamle.

Skærmlink er skrivebeskyttede og deler kun det valgte panels visningsdata. HTTP er ikke krypteret. Brug ikke følsomme værdier, gæstenet, port forwarding eller en offentlig proxy. Administration og HA-nøgler forbliver bag Ingress. Visningen opdaterer selv cirka hvert femte sekund.

En fiktiv lokal testside er tidligere vist på en fysisk Nest Hub. Det gemte panels samlede HAOS- og hardwareforløb er endnu ikke verificeret.
