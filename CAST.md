# Skærmvisning på lokalnettet

Denne kandidat bruger DashCast til at åbne skærmlink på Nest Hub. Du skal ikke registrere din egen modtager hos Google. Cast-knappen bruger en allerede opsat [DashCast-integration](https://github.com/AlexxIT/DashCast) og Home Assistants [Google Cast-integration](https://www.home-assistant.io/integrations/cast/). Appen installerer ikke de integrationer for dig. Et lokalt skærmlink kræver ingen af dem.

1. Åbn **Nest Panel → Konfiguration** i Home Assistant. Slå **lan_display** til og tildel **8100/tcp** en værtsport under **Netværk**. Gem og genstart appen.
2. Gem et panel i **Panelbygger**. Brug kun felter, der må ses på en fælles skærm.
3. Under **Lokalt skærmlink**, indtast Home Assistants private IPv4-adresse og den tildelte værtsport.
4. Vælg **Find skærme → vælg en ledig skærm → Cast panel**. Appen forsøger ikke at overtage en skærm, som Home Assistant melder optaget, og bruger ikke tvungen afspilning. Status skifter først til bekræftet, når siden på skærmen har vist indholdet. Der er ingen automatisk omcasting.
5. Uden DashCast-integrationen kan du i stedet vælge **Opret skærmlink** for en almindelig lokal browser eller en anden DashCast-afsender.
6. Panelbyggeren må nu lukkes. Vælg **Luk skærmlink** for at trække adgangen tilbage. Skærmen fjerner indholdet ved næste opdatering; stop selve cast-sessionen separat i Google Home. Linket udløber efter 24 timer eller ved genstart, sletning eller ændring af panelet. Et nyt link til samme panel erstatter det gamle.

Skærmlink er skrivebeskyttede og deler kun det valgte panels visningsdata. HTTP er ikke krypteret. Brug ikke følsomme værdier, gæstenet, port forwarding eller en offentlig proxy. Administration og HA-nøgler forbliver bag Ingress. Visningen opdaterer selv cirka hvert femte sekund.

En fiktiv lokal testside er tidligere vist på en fysisk Nest Hub. Det gemte panels samlede HAOS- og hardwareforløb er endnu ikke verificeret.
