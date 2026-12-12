const progression = [[45,52,57,60],[41,48,53,57],[48,55,60,64],[43,50,55,59]];
const rate = 11025;
const hz = (note:number) => 440 * 2 ** ((note - 69) / 12);

export function demoWave(duration:number, variant:number) {
  const frames = rate * duration;
  const wave = Buffer.alloc(44 + frames * 2);
  wave.write("RIFF"); wave.writeUInt32LE(wave.length - 8,4); wave.write("WAVEfmt ",8);
  wave.writeUInt32LE(16,16); wave.writeUInt16LE(1,20); wave.writeUInt16LE(1,22);
  wave.writeUInt32LE(rate,24); wave.writeUInt32LE(rate * 2,28); wave.writeUInt16LE(2,32); wave.writeUInt16LE(16,34);
  wave.write("data",36); wave.writeUInt32LE(frames * 2,40);
  const beat = 60 / (92 + variant * 6);
  const offset = [0,3,5,-2,7,2][variant];
  const chords = progression.map(chord => chord.map(note => [hz(note+offset),hz(note+offset-12)]));
  for (let i=0;i<frames;i++) {
    const t=i/rate, b=t/beat, slot=Math.floor(b*2), sub=(b*2-slot)*beat/2;
    const chord=chords[Math.floor(b/4)%chords.length], index=[0,2,1,2,3,2,1,3][slot%8];
    const f=chord[index][0], theta=2*Math.PI*f*sub;
    const note=(Math.sin(theta)+.23*Math.sin(theta*2)+.12*Math.sin(theta*3))*Math.exp(-sub*10)*Math.min(1,sub*260);
    const pulse = (b%1)*beat;
    const bass = Math.sin(2*Math.PI*chord[0][1]*t)*Math.exp(-pulse*5)*Math.min(1,pulse*160);
    const kick=Math.sin(2*Math.PI*(56*pulse+24*(1-Math.exp(-pulse*42))/42))*Math.exp(-pulse*23);
    const fade=Math.min(1,t*3,(duration-t)*.5);
    wave.writeInt16LE(Math.round((note*.28+bass*.16+kick*.08)*fade*32767),44+i*2);
  }
  return wave;
}
