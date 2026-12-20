# FFmpeg audio verification (2026-12-06)

Apple Silicon, FFmpeg 7.1.6 from `weltradio/ffmpeg`. The catalog probe decoded a half-second sample with the arguments used by `radio-catalog.cjs`, including the same protocol whitelist. Results for all bundled base and optional-pack streams:

```text
paradise ok
groove-salad ok
drone-zone ok
secret-agent ok
hamburg ok
ndr2 ok
njoy ok
ndrblue ok
fip ok
fip-jazz ok
fip-groove ok
fip-electro ok
radio3 ok
clasica ok
nacional ok
exterior ok
shonan ok
setagaya ok
nfrs ok
moon-mission ok
bremen-zwei ok
bremen-next ok
ndr-kultur ok
ndr-903 ok
rp-rock ok
rp-mellow ok
indiepop ok
folk-forward ok
scenesat ok
nectarine ok
rainwave-chip ok
slay ok
```

The 20 base stations were also sampled in quality T using the `world-radio.cjs` argument order, stopping once audio arrived. The first attempt produced:

```text
paradise FAIL [in#0 @ 0x7b14c10000] Error opening input: Server returned 403 Forbidden (access denied) | Error opening input file https://stream.radioparadise.com/mp3-320. | Error opening input files: Server returned 403 Forbidden (access denied)
groove-salad ok
drone-zone ok
secret-agent ok
hamburg ok
ndr2 ok
njoy ok
ndrblue ok
fip ok
fip-jazz ok
fip-groove ok
fip-electro ok
radio3 ok
clasica ok
nacional ok
exterior ok
shonan ok
setagaya ok
nfrs ok
moon-mission ok
```

A later independent test of Radio Paradise produced audio in T, S and L, but H initially received HTTP 403. A subsequent H retry also produced audio. Groove Salad produced audio in T, H, S and L. The 403 is an intermittent upstream HTTP response; it prevents claiming every stream and mode passed on every attempt. These tests are live network observations, not a guarantee of future station availability.
