# Black MIDI-CV V2: project reference

This is a brief, locally readable reference for the sequencer, not a replacement for the manufacturer's documentation. Sources: [Erica Synths product page and FAQ](https://www.ericasynths.lv/black-midi-cv-v2-69/) and its [English user manual](https://www.ericasynths.lv/service/file/download/product_id/333/file_id/105/).

## Relevant capabilities

- The interface supports two CV/gate voices and can be configured for two independent MIDI channels.
- The manufacturer specifies a 0–8 V CV range, 5 V gate and clock outputs, and four clock pulses per beat.
- There is one configurable MOD output, with velocity or modulation wheel as the source. It is shared, not a separate output for each voice.

## Using it with this sequencer

- Configure the interface for independent channels 1 and 2; connect their CV and gate outputs to the intended voices. The manufacturer's FAQ describes channel assignment.
- Set MOD to velocity for per-note impact (humidity sets the overall level), and patch it to the desired modulation input through an attenuator. The sequencer sends velocity with Note On, not modulation-wheel CC.
- The CLK output can drive another module's clock input. The sequencer sends MIDI Start, clock at 24 ticks per beat, and Stop; the interface's CLK output is specified at four pulses per beat.
- The default channel 10 is an extra MIDI voice; the two-voice interface cannot supply a third independent CV/gate voice.
- With the default channel order, use `npm start -- --once --port "Exact MIDI output name"` to check channel 1 followed by channel 2. Start with low volume and modest modulation.

The physical module and its MIDI-note-to-voltage mapping, velocity behavior across the two channels, and clock output have not been verified with this app. The 0–8 V specification alone does not establish which MIDI notes produce those voltages. Consult the manual and test the patch before relying on its range or behavior.
