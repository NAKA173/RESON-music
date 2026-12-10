import type { DatabaseSync } from 'node:sqlite';

/** All names, biographies, counts and posts below are fictional presentation fixtures. */
export function seedDatabase(connection: DatabaseSync) {
  if (connection.prepare('SELECT value FROM metadata WHERE key=?').get('seed_version')) return;
  const now = new Date().toISOString();
  const artists = [
    ['a01', 'u_demo', '澪 / mio', 'mio', '川辺で拾った音と、ピアノの小さな余韻。暮らしの隙間に置ける音楽を作っています。', '京都', ['Ambient', 'Piano', '水辺', '静かな朝'], '#96b1a4', 348, 2810, 186],
    ['a02', 'u_yuge', 'yuge', 'yuge', '古いギターと、窓の外の風景。日々の輪郭を歌にしています。', '長野', ['Indie Folk', 'Acoustic', '帰り道', '日本語詞'], '#c8b397', 217, 1480, 112],
    ['a03', 'u_nuit', 'nuit', 'nuit', '夜更けの電子音。遠くの街の灯りを思いながら。', '東京', ['Electronic', 'Downtempo', '雨の夜', '深夜'], '#8d96aa', 492, 4320, 247],
    ['a04', 'u_kiri', 'KIRI', 'kiri', '森のフィールドレコーディングと、ゆるやかなジャズの間。', '札幌', ['Jazz', 'Field Recording', '森', '読書'], '#adb596', 164, 860, 74],
    ['a05', 'u_orbital', 'ORBITAL DAYS', 'orbital-days', '反復するギターとドラム。軌道を少しずつずらしていく四人組。', '大阪', ['Alternative', 'Post Rock', 'ギター', '数学的'], '#c09b87', 630, 4980, 321],
    ['a06', 'u_ao', 'ao', 'ao', '声とシンセサイザーでつづる、小さな風景の記録。', '福岡', ['Dream Pop', 'Electronic', '海', '余白'], '#9aabc0', 128, 620, 68],
  ] as const;
  const tracks = [
    ['t01','a01','水面の向こう','水と余白',186,'Ambient',['Piano','水辺','静かな朝'],'#aec1b3',0,1284,87,24,0.88],
    ['t02','a02','帰り道のかたち','暮れゆく窓',204,'Indie Folk',['Acoustic','帰り道','日本語詞'],'#ceb89c',0,804,63,18,0.82],
    ['t03','a03','午前二時の交差点','MIDNIGHT STUDIES',216,'Electronic',['Downtempo','雨の夜','深夜'],'#8c96ad',0,2310,142,41,0.91],
    ['t04','a04','木漏れ日のリズム','FOREST NOTES',174,'Jazz',['Field Recording','森','読書'],'#aeb89a',0,536,46,12,0.86],
    ['t05','a05','軌道をはずれて','Parallel Lines',228,'Alternative',['Post Rock','ギター','数学的'],'#c7a38c',0,3060,204,67,0.89],
    ['t06','a06','青の余白','ゆれる部屋',192,'Dream Pop',['Electronic','海','余白'],'#9bb0c3',0,384,35,9,0.84],
    ['t07','a01','雨粒のアトリエ','水と余白',162,'Ambient',['Piano','雨の夜','集中'],'#b2bfb8',0,1526,96,29,0.90],
    ['t08','a02','遠い駅の灯','暮れゆく窓',198,'Indie Folk',['Acoustic','旅','日本語詞'],'#c8ae94',0,676,51,15,0.85],
    ['t09','a03','Slow Orbit','MIDNIGHT STUDIES',234,'Electronic',['反復','深夜','浮遊感'],'#a2a4b5',0,2010,130,38,0.87],
    ['t10','a04','白い息、春の予感','FOREST NOTES',180,'Jazz',['Piano','朝','読書'],'#b5bdac',0,324,28,8,0.83],
    ['t11','a05','まだ名前のない朝','Parallel Lines',222,'Alternative',['ギター','希望','散歩'],'#c4ac9d',0,1920,156,47,0.88],
    ['t12','a06','空想の海図','ゆれる部屋',168,'Electronic',['海','AI生成を含む','実験'],'#a5b8bd',1,236,21,6,0.79],
  ] as const;
  connection.exec('BEGIN IMMEDIATE');
  try {
    const userInsert = connection.prepare('INSERT INTO users(id,email,display_name,handle,role,bio,music_tags,avatar,verified,is_demo,invite_code,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)');
    const artistInsert = connection.prepare('INSERT INTO artists(id,user_id,name,slug,bio,location,tags,cover,avatar,verified,founding,founding_until,base_followers,base_plays,base_listeners,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
    artists.forEach(([id,userId,name,slug,bio,location,tags,color,followers,plays,listeners], index) => {
      userInsert.run(userId, `${slug}@example.invalid`, name, slug, 'artist', bio, JSON.stringify(tags), color, 1, userId === 'u_demo' ? 1 : 0, `RESON-${slug.toUpperCase()}`, now, now);
      artistInsert.run(id,userId,name,slug,bio,location,JSON.stringify(tags),`/artwork/t${String(index+1).padStart(2,'0')}.svg`,color,1,index===0?1:0,index===0?'2027-09-01T00:00:00.000Z':null,followers,plays,listeners,now,now);
    });
    userInsert.run('u_haru','haru@example.invalid','はる','haru','listener','街を歩きながら、知らない音に出会うのが好きです。','["Ambient","Jazz"]','#d3bea0',1,0,'RESON-HARU',now,now);
    userInsert.run('u_sora','sora@example.invalid','そら','sora','listener','夜の音楽を集めています。','["Electronic","Dream Pop"]','#b1bfd0',1,0,'RESON-SORA',now,now);
    const trackInsert=connection.prepare('INSERT INTO tracks(id,artist_id,title,album,duration,genre,tags,cover,color,is_ai,base_plays,base_supports,base_boosts,base_completion,release_date,is_seed,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
    tracks.forEach(([id,artistId,title,album,duration,genre,tags,color,isAi,plays,supports,boosts,completion]) => {
      trackInsert.run(id,artistId,title,album,duration,genre,JSON.stringify(tags),`/artwork/${id}.svg`,color,isAi,plays,supports,boosts,completion,'2026-09-18',1,'active',now,now);
    });
    const postInsert=connection.prepare('INSERT INTO posts(id,user_id,content,track_id,visibility,created_at,updated_at) VALUES(?,?,?,?,?,?,?)');
    postInsert.run('p01','u_demo','川沿いを歩いていて見つけた、小さな水音から。新しい曲「水面の向こう」を公開しました。目を閉じて聴いてもらえたらうれしいです。','t01','public',now,now);
    postInsert.run('p02','u_haru','帰り道に偶然流れてきた曲。急がなくてもいいよ、と言ってもらえた気がしました。今日はこれをもう一度。','t02','public',new Date(Date.now()-3600000).toISOString(),now);
    postInsert.run('p03','u_nuit','雨の夜に、新しいトラックを。ヘッドホンでゆっくりどうぞ。','t03','public',new Date(Date.now()-7200000).toISOString(),now);
    postInsert.run('p04','u_sora','最近は再生数より、最後まで聴きたくなるかで音楽を探しています。ここで出会った音を少しずつ集めていきたい。',null,'public',new Date(Date.now()-10800000).toISOString(),now);
    connection.prepare('INSERT INTO playlists(id,user_id,name,description,visibility,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run('pl01','u_haru','窓辺、午後三時','本を閉じて、少しだけ遠くを見る時間。','public',now,now);
    ['t01','t04','t07','t10'].forEach((trackId,index)=>connection.prepare('INSERT INTO playlist_tracks(playlist_id,track_id,position,created_at) VALUES(?,?,?,?)').run('pl01',trackId,index,now));
    connection.prepare('INSERT INTO notifications(id,user_id,content,created_at,updated_at) VALUES(?,?,?,?,?)').run('n_demo','u_demo','ローカル体験へようこそ。カタログと表示件数は架空データです。音源はコードで合成した試聴音源で、決済・送金は発生しません。',now,now);
    connection.prepare('INSERT INTO metadata(key,value) VALUES(?,?)').run('seed_version','3.1.0');
    connection.exec('COMMIT');
  } catch (error) { connection.exec('ROLLBACK'); throw error; }
}
