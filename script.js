        // ===== Supabase =====
        const SUPABASE_URL = 'https://kmifcxoaabqncuoumiiv.supabase.co';          // Project Settings > API > Project URL
        const SUPABASE_ANON_KEY = 'sb_publishable_UZ-aqUB_JVUMS5qX0zhK5Q_gL48nqAm'; // anon public key (BUKAN service_role)
        const RECOVERY = /type=recovery/.test(location.hash);
        const db = SUPABASE_URL.startsWith('https://') ? supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
        // Deteksi akun aktif: kirim sinyal "sedang membuka web" tiap 30 detik selama sudah login
        const pingAktif = () => { if (!db) return; db.auth.getSession().then(({ data }) => { if (data && data.session) { Promise.resolve(db.rpc('mitra_ping')).catch(() => { }); return db.rpc('ping_aktif'); } }).catch(() => { }); };
        const setOffline = () => (db ? Promise.all([Promise.resolve(db.rpc('set_offline')).catch(() => { }), Promise.resolve(db.rpc('mitra_offline')).catch(() => { })]) : Promise.resolve());
        if (db) { pingAktif(); setInterval(pingAktif, 5000); window.addEventListener('pagehide', () => { setOffline(); }); db.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_IN') setTimeout(pingAktif, 500); }); }
        // Kode referral mitra dari link ?ref=KODE (disimpan selama sesi browser)
        const REF = (() => { try { const r = (new URLSearchParams(location.search).get('ref') || sessionStorage.getItem('edu_ref') || '').trim().toUpperCase(); if (r && !sessionStorage.getItem('edu_ref')) { sessionStorage.setItem('edu_ref', r); if (db) db.rpc('catat_klik', { p_kode: r }).then(() => { }, () => { }); } return r; } catch (x) { return ''; } })();
        const DB_BELUM = 'Supabase belum dikonfigurasi: isi SUPABASE_URL dan SUPABASE_ANON_KEY di eduservice.html.';
        // Akun TERVERIFIKASI bila profil berisi nama lengkap, nomor WhatsApp, dan jenjang (sekolah/kampus, jurusan, NIM tidak wajib).
        const profilLengkap = p => !!(p && String(p.nama || '').trim().length >= 2 && String(p.no_hp || '').replace(/\D/g, '').length >= 9 && String(p.jenjang || '').trim() && String(p.kampus || '').trim() && String(p.jurusan || '').trim());
        async function ambilProfil(user) {
            const { data: p } = await db.from('profiles').select('nama,peran').eq('id', user.id).maybeSingle();
            const md = user.user_metadata || {};
            return {
                nama: (p && p.nama) || md.nama || md.full_name || (user.email || '').split('@')[0] || 'Pengguna',
                peran: p ? p.peran : 'klien'
            };
        }
        // Akun login nomor HP memakai email teknis internal; jangan ditampilkan ke user
        const EMAIL_HP = /@phone\.eduservice\.local$/;
        let FOTO = null; // { path, url, exp } foto profil (URL bertanda tangan)
        const emailTampil = e => (e && !EMAIL_HP.test(e)) ? e : '';
        function subAkun(user) {
            const em = user.email || '';
            if (EMAIL_HP.test(em)) { const hp = (user.user_metadata && user.user_metadata.phone) || em.split('@')[0]; return '+' + hp; }
            return em;
        }
        function catatIngat() {
            try {
                const c = loginRoot.getElementById('lIngat');
                const on = location.hash !== '#masuk' || !c || c.checked;
                localStorage.setItem('edu_ingat', on ? '1' : '0');
                sessionStorage.setItem('edu_aktif', '1');
            } catch (e) { }
        }
        // Akun yang daftar lewat nomor HP: nomornya dipakai sebagai No. WhatsApp di profil
        function hpAkun(user) {
            if (!EMAIL_HP.test(user.email || '')) return '';
            const raw = String((user.user_metadata && user.user_metadata.phone) || (user.email || '').split('@')[0]).replace(/\D/g, '');
            if (raw.length < 9) return '';
            return raw.startsWith('62') ? '0' + raw.slice(2) : raw.startsWith('0') ? raw : '0' + raw;
        }
        const HP_SINKRON = {}, FOTO_SINKRON = {};
        function tampilMasuk(user, prof, pulih) { if (!pulih) catatIngat(); setUser(prof.nama, subAkun(user)); setAuth(true); muatAkun(user); syncNotif(user); }

        // Panggil edge function Supabase (OTP Telegram) dan ambil pesan error yang ramah
        async function fnCall(name, body) {
            const { data, error } = await db.functions.invoke(name, { body });
            if (error) {
                let msg = 'Terjadi kesalahan, coba lagi.';
                try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (_) { }
                throw new Error(msg);
            }
            return data;
        }

        // Setiap halaman hidup di Shadow DOM sendiri supaya CSS-nya tidak bentrok
        function mount(id, tpl) {
            const host = document.getElementById(id);
            const root = host.attachShadow({ mode: 'open' });
            root.appendChild(document.getElementById(tpl).content.cloneNode(true));
            // CSS tiap halaman kini file terpisah: tahan tampilan sampai stylesheet selesai dimuat (tanpa kedip tanpa gaya)
            const links = root.querySelectorAll('link[rel="stylesheet"]');
            if (links.length) {
                host.style.visibility = 'hidden';
                let sisa = links.length;
                const beres = () => { if (--sisa <= 0) host.style.visibility = ''; };
                links.forEach(l => { l.addEventListener('load', beres); l.addEventListener('error', beres); });
                setTimeout(() => { host.style.visibility = ''; }, 3000);
            }
            return root;
        }
        // ===== Halaman info: FAQ, Syarat, Privasi, Etika, Bantuan (dibuka dari semua link footer) =====
        const INFO = {
            faq: ['FAQ', `<h4>Bagaimana cara memesan?</h4><p>Masuk atau daftar, pilih jasa, isi judul dan deadline, unggah berkas, lalu tekan <b>Kirim Pesanan Sekarang</b>. Setelah itu lanjutkan konfirmasi lewat WhatsApp.</p>
<h4>Berapa biayanya?</h4><p>Angka di form adalah estimasi harga mulai. Nominal final dikonfirmasi lewat WhatsApp setelah berkas diperiksa.</p>
<h4>Bagaimana memakai kupon?</h4><p>Ketik kode di kolom Kode Kupon pada form pemesanan lalu tekan Terapkan. Kode kupon dari mitra/influencer memberi diskon <b>20%</b> khusus <b>pembeli pertama</b>. Kupon hanya bisa dipakai <b>1 kali per akun</b>.</p>
<h4>Bisa mengubah pesanan yang sudah dikirim?</h4><p>Bisa. Tekan Edit pada kartu konfirmasi, ubah datanya, lalu kirim lagi. Pesanan yang sama akan diperbarui, bukan dibuat ganda.</p>
<h4>Bagaimana dengan revisi?</h4><p>Beberapa paket menyertakan revisi, misalnya revisi catatan dosen. Detailnya ada di kartu paket masing-masing.</p>
<h4>Lupa kata sandi?</h4><p>Isi email di halaman Masuk, klik <b>Lupa Kata Sandi?</b>, lalu ikuti tautan yang dikirim ke email Anda.</p>
<h4>Di mana melihat status pesanan?</h4><p>Buka menu akun di pojok kanan atas, lalu pilih <b>Pesanan Aktif</b>.</p>`],
            syarat: ['Syarat & Ketentuan', `<p>Dengan memakai EduService, Anda menyetujui hal-hal berikut.</p>
<h4>1. Pemesanan</h4><p>Pesanan dianggap masuk setelah formulir terkirim. Harga final, waktu pengerjaan, dan cakupan pekerjaan disepakati lewat WhatsApp sebelum pengerjaan dimulai.</p>
<h4>2. Data dan berkas</h4><p>Anda memastikan berkas yang diunggah adalah milik Anda atau Anda berhak memakainya, dan informasi yang diisi benar.</p>
<h4>3. Pembayaran</h4><p>Pembayaran dilakukan sesuai nominal yang sudah disepakati. Status pembayaran dicatat oleh tim EduService.</p>
<h4>4. Revisi</h4><p>Revisi mengikuti ketentuan pada paket yang dipilih dan harus diajukan sesuai cakupan pesanan awal.</p>
<h4>5. Perubahan</h4><p>Ketentuan dapat diperbarui sewaktu-waktu. Versi terbaru selalu ditampilkan di halaman ini.</p>`],
            privasi: ['Kebijakan Privasi', `<p>Kami hanya memakai data Anda untuk menjalankan layanan.</p>
<h4>Data yang kami simpan</h4><p>Nama, email atau nomor HP, data profil yang Anda isi, detail pesanan, dan berkas yang Anda unggah.</p>
<h4>Cara memakainya</h4><p>Untuk memproses pesanan, menghubungi Anda lewat WhatsApp, mengirim kode verifikasi, dan menampilkan riwayat pesanan di akun Anda.</p>
<h4>Berbagi data</h4><p>Berkas dan detail pesanan hanya dilihat oleh tim yang menangani pesanan Anda. Kami tidak menjual data Anda.</p>
<h4>Kontrol Anda</h4><p>Anda bisa menyembunyikan nomor WhatsApp di kartu pelajar, mengganti kata sandi, dan keluar dari semua perangkat lewat menu Pengaturan akun.</p>`],
            etika: ['Etika Akademis', `<p>EduService adalah layanan pendampingan akademik.</p>
<h4>Cara memakai hasil</h4><p>Hasil pekerjaan dimaksudkan sebagai bahan belajar, rujukan, dan bimbingan. Anda bertanggung jawab memakainya sesuai aturan kampus atau institusi Anda.</p>
<h4>Kejujuran akademik</h4><p>Pelajari, olah ulang, dan cantumkan sumber dengan benar. Patuhi kebijakan integritas akademik institusi Anda.</p>
<h4>Yang tidak kami layani</h4><p>Pemalsuan data, manipulasi hasil penelitian, dan permintaan yang melanggar hukum atau aturan ujian.</p>`],
            bantuan: ['Pusat Bantuan', `<p>Butuh bantuan soal pesanan, revisi, atau akun? Hubungi kami lewat WhatsApp.</p>
<p><a href="#" data-wa style="display:inline-block;background:#16a34a;color:#fff;text-decoration:none;font-weight:700;border-radius:9px;padding:10px 16px">Hubungi CS WhatsApp</a></p>
<h4>Pertanyaan umum</h4><p>Jawaban cepat ada di bagian <a href="#" data-buka="faq">FAQ</a>.</p>
<h4>Masalah akun</h4><p>Lupa kata sandi bisa direset dari halaman Masuk. Untuk keluar dari semua perangkat, buka menu akun lalu Pengaturan.</p>`]
        };
        const infoBox = document.createElement('div');
        infoBox.hidden = true;
        infoBox.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px';
        infoBox.innerHTML = `<style>#infoCard{background:#fff;color:#111827;border-radius:14px;max-width:520px;width:100%;max-height:86vh;display:flex;flex-direction:column;font-family:'Plus Jakarta Sans',sans-serif}
#infoCard header{display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid #e5e7eb}
#infoCard header b{font-size:17px}#infoCard header button{border:none;background:#f3f4f6;border-radius:8px;width:30px;height:30px;font-size:18px;cursor:pointer}
#infoNav{display:flex;flex-wrap:wrap;gap:6px;padding:10px 20px 0}#infoNav button{border:1px solid #d1d5db;background:#fff;border-radius:99px;padding:5px 11px;font:600 12px 'Plus Jakarta Sans',sans-serif;cursor:pointer;color:#374151}
#infoNav button.on{background:#1f2a60;border-color:#1f2a60;color:#fff}
#infoBody{padding:6px 20px 20px;overflow:auto;font-size:13.5px;line-height:1.6;color:#374151}#infoBody h4{margin:14px 0 2px;font-size:14px;color:#111827}#infoBody p{margin:4px 0}#infoBody a{color:#2563eb}</style>
<div id="infoCard" role="dialog" aria-modal="true" aria-labelledby="infoT"><header><b id="infoT"></b><button type="button" id="infoX" aria-label="Tutup">&times;</button></header><div id="infoNav"></div><div id="infoBody"></div></div>`;
        document.body.appendChild(infoBox);
        function bukaInfo(k) {
            if (!INFO[k]) return;
            infoBox.querySelector('#infoT').textContent = INFO[k][0];
            infoBox.querySelector('#infoBody').innerHTML = INFO[k][1];
            infoBox.querySelector('#infoNav').innerHTML = Object.keys(INFO).map(x => '<button type="button" data-k="' + x + '" class="' + (x === k ? 'on' : '') + '">' + INFO[x][0] + '</button>').join('');
            infoBox.hidden = false; document.body.style.overflow = 'hidden';
        }
        const tutupInfo = () => { infoBox.hidden = true; document.body.style.overflow = ''; };
        infoBox.addEventListener('click', e => {
            const t = e.target;
            if (t === infoBox || t.id === 'infoX') return tutupInfo();
            if (t.dataset && t.dataset.k) return bukaInfo(t.dataset.k);
            if (t.dataset && t.dataset.buka) { e.preventDefault(); return bukaInfo(t.dataset.buka); }
            if (t.dataset && t.dataset.wa !== undefined) { e.preventDefault(); window.open('https://wa.me/' + WA_NUMBER, '_blank', 'noopener'); }
        });
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && !infoBox.hidden) tutupInfo(); });
        function bindInfo(root) {
            root.querySelectorAll('a[href="#"]').forEach(a => {
                if (a.classList.contains('pp-i') || a.classList.contains('logo')) return;
                const t = a.textContent.toLowerCase();
                const k = a.classList.contains('help') ? 'bantuan' : /faq/.test(t) ? 'faq' : /syarat/.test(t) ? 'syarat' : /privasi/.test(t) ? 'privasi' : /etik/.test(t) ? 'etika' : /bantuan/.test(t) ? 'bantuan' : null;
                if (!k) return;
                a.dataset.info = k;
                a.addEventListener('click', e => { e.preventDefault(); bukaInfo(k); });
            });
        }
        const homeRoot = mount('view-home', 'tpl-home');
        bindInfo(homeRoot);
        // ===== Statistik & cerita pengguna: data asli dari Supabase (disetujui admin) =====
        async function muatPublik() {
            if (!db) return;
            const R = id => homeRoot.getElementById(id), esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
            try {
                const { data: st, error } = await db.rpc('statistik_publik');
                if (!error && st) {
                    const n = Number(st.rating_n) || 0, avg = Number(st.rating_avg) || 0;
                    // Rating kepuasan bertingkat: semua bintang dijumlahkan (rating 3 + rating 2 = setara 1 rating 5); 100 klien bintang 5 (= 500 bintang) = 1.0, maksimal 5.0
                    let skor = Math.min(5, Math.floor(n * avg / 500 * 10 + 1e-9) / 10);
                    try { const rk = await db.rpc('rating_kepuasan'); if (!rk.error && rk.data && rk.data.skor != null) skor = Math.min(5, Number(rk.data.skor) || 0); } catch (e) { }
                    R('stTugas').textContent = (Number(st.tugas_selesai) || 0).toLocaleString('id-ID');
                    R('stMitra').textContent = (Number(st.mitra) || 0).toLocaleString('id-ID');
                    R('stRating').textContent = n ? skor.toFixed(1) + ' / 5.0' : 'Belum ada';
                    R('tRate').textContent = n ? skor.toFixed(1) + ' / 5.0' : 'Belum ada penilaian';
                    R('tRateN').textContent = n ? 'dari ' + n.toLocaleString('id-ID') + ' penilaian pengguna' : '';
                }
            } catch (e) { }
            try {
                const { data: ts, error } = await db.rpc('testimoni_publik');
                const g = R('tGrid'); if (!g || error) return;
                const star = '<svg class="star" viewBox="0 0 24 24"><use href="#i-star" /></svg>';
                const DEF = [
                    { rating: 5, isi: 'Makalah Sosiologi nilai A! Format rapi banget, sumber kutipan lengkap, dan dikerjakan cepat tanpa copy-paste Wikipedia. Teman-teman sekelas pada nanyain bikin di mana.', nama: 'Annisa Zahra', jenjang: 'Kelas XII, SMA Negeri 1 Jakarta' },
                    { rating: 5, isi: 'Tugas PPT Pengantar Sistem Informasi selesai rapi dalam hitungan jam sebelum jam kuliah. Desainnya estetik, dosen mengapresiasi cara penyajian poinnya yang ringkas.', nama: 'Farhan Aditya', jenjang: 'Maba Semester 1, Fasilkom' },
                    { rating: 5, isi: 'Laporan PKL dan praktikum formatnya dibantu rapiin margin 4-4-3-3, beres tanpa pusing. Cek typo dan daftar pustakanya juga pas banget sama pedoman sekolah!', nama: 'Dewi Lestari', jenjang: 'Siswa SMK Farmasi Bandung' }
                ];
                // Cerita yang disetujui admin tampil lebih dulu; sisa slot (sampai 3) diisi cerita bawaan
                const asli = ts || [], daftar = asli.concat(DEF.slice(0, Math.max(0, 3 - asli.length)));
                g.innerHTML = daftar.map(t => {
                    const nm = String(t.nama || 'Pengguna'), ini = nm.replace(/[^\p{L}\s]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
                    return '<div class="tcard"><div class="stars">' + star.repeat(Math.max(1, Math.min(5, Number(t.rating) || 5))) + '</div><p>“' + esc(t.isi) + '”</p><div class="who"><div class="av">' + esc(ini) + '</div><div><b>' + esc(nm) + '</b>' + (t.jenjang ? '<small>' + esc(t.jenjang) + '</small>' : '') + '</div></div></div>';
                }).join('');
            } catch (e) { }
        }
        muatPublik();
        function keBagian(h) {
            const t = (h === '#' || h === '#home') ? null : homeRoot.getElementById(h.slice(1));
            if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
            else window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        homeRoot.querySelectorAll('a[href^="#"]').forEach(a => {
            const h = a.getAttribute('href');
            if (a.dataset.info) return;
            if (h === '#masuk' || h === '#pesan' || h === '#daftar') return;
            a.addEventListener('click', e => { e.preventDefault(); keBagian(h); });
        });
        // Menu atas: cukup arahkan kursor (tanpa klik), halaman langsung bergeser ke bagian itu
        if (window.matchMedia('(hover: hover)').matches) {
            homeRoot.querySelectorAll('nav a[href^="#"]').forEach(a => {
                const h = a.getAttribute('href');
                let tm = null;
                a.addEventListener('mouseenter', () => { clearTimeout(tm); tm = setTimeout(() => keBagian(h), 150); });
                a.addEventListener('mouseleave', () => clearTimeout(tm));
            });
        }
        const loginRoot = mount('view-login', 'tpl-login');
        bindInfo(loginRoot);
        // Cegah autofill browser mengisi kata sandi login: kosongkan bila bukan diketik pengguna
        (function (root) {
            const pw = root.getElementById('password'); if (!pw) return; let typed = false;
            ['keydown', 'paste'].forEach(ev => pw.addEventListener(ev, () => { typed = true; }));
            const clr = () => { if (!typed && root.activeElement !== pw) pw.value = ''; };
            [150, 500, 1200, 2500].forEach(t => setTimeout(clr, t));
            window.addEventListener('pageshow', () => { typed = false; clr(); });
        })(loginRoot);
        // ===== Form pemesanan =====
        const WA_NUMBER = '6285792304673'; // nomor WhatsApp tujuan pesanan
        const orderRoot = mount('view-order', 'tpl-order');
        bindInfo(orderRoot);
        (function (root) {
            const SV = {
                'Perbaikan Kata': { base: 25000, rng: 15000, field: 'kata & tata bahasa' },
                'PPT Presentasi': { base: 35000, rng: 25000, field: 'desain presentasi' },
                'Makalah & Essay': { base: 50000, rng: 50000, field: 'penulisan ilmiah' },
                'Perapian File': { base: 20000, rng: 15000, field: 'format dokumen' },
                'Olah Data Statistik': { base: 150000, rng: 100000, field: 'analisis data' },
                'Review Jurnal & Proposal': { base: 200000, rng: 150000, field: 'bimbingan akademik' },
                'Penerjemahan Dokumen': { base: 40000, rng: 40000, field: 'penerjemahan dokumen' },
                'Daftar Pustaka & Sitasi': { base: 25000, rng: 15000, field: 'sitasi & referensi' },
                'Desain Poster & Infografis': { base: 45000, rng: 40000, field: 'desain grafis' },
                'Kuesioner & Instrumen Penelitian': { base: 80000, rng: 70000, field: 'instrumen penelitian' },
                'Ringkasan Materi & Soal': { base: 30000, rng: 25000, field: 'ringkasan materi' },
                'Pembuatan Artikel': { base: 60000, rng: 60000, field: 'penulisan artikel' }
            };
            const berkasWajib = () => false; // unggah berkas tidak wajib untuk semua jasa (boleh dikosongkan)
            let diskonPct = 0, kodeKupon = ''; // kupon mitra: diskon % (dari server), 1x per akun
            let savedId = null, savedPath = null, savedFile = null;
            const rp = n => 'Rp ' + n.toLocaleString('id-ID');
            const $ = id => root.getElementById(id);
            const svc = () => root.querySelector('input[name="svc"]:checked').value;
            function refresh() {
                const v = svc(), d = SV[v];
                $('spCat').textContent = v;
                $('spField').textContent = d.field;
                const rq = $('reqFile'); if (rq) { rq.textContent = berkasWajib() ? '*' : '(opsional)'; rq.style.fontWeight = berkasWajib() ? '' : '500'; }
                const f = 1 - diskonPct / 100;
                $('est').textContent = rp(Math.round(d.base * f)) + ' - ' + rp(Math.round((d.base + d.rng) * f));
            }
            // ===== Spesialis dari database (karyawan) =====
            const KATA = {
                'Perbaikan Kata': ['kata', 'bahasa', 'typo', 'parafrase', 'turnitin', 'edit'],
                'PPT Presentasi': ['ppt', 'presentasi', 'slide', 'desain'],
                'Makalah & Essay': ['makalah', 'essay', 'esai', 'laporan', 'ilmiah', 'tulis'],
                'Perapian File': ['format', 'rapi', 'mendeley', 'margin', 'dokumen'],
                'Olah Data Statistik': ['statistik', 'data', 'spss', 'sem', 'pls', 'python'],
                'Review Jurnal & Proposal': ['jurnal', 'proposal', 'skripsi', 'review'],
                'Penerjemahan Dokumen': ['terjemah', 'bahasa', 'inggris', 'translate'],
                'Daftar Pustaka & Sitasi': ['pustaka', 'sitasi', 'mendeley', 'zotero', 'referensi'],
                'Desain Poster & Infografis': ['desain', 'poster', 'infografis', 'grafis'],
                'Kuesioner & Instrumen Penelitian': ['kuesioner', 'instrumen', 'penelitian', 'survei', 'statistik'],
                'Ringkasan Materi & Soal': ['ringkasan', 'materi', 'soal', 'rangkuman'],
                'Pembuatan Artikel': ['artikel', 'tulis', 'menulis', 'konten', 'blog', 'ilmiah']
            };
            let SPES = null;
            const escH = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
            const IC_STAR = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M12 2l3 6.5 7 .9-5.2 4.8 1.4 7L12 17.8 5.8 21.2l1.4-7L2 9.4l7-.9z"/></svg>';
            const IC_OK = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/></svg>';
            const IC_BOLT = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>';
            const IC_CLK = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
            async function muatSpesialis() {
                if (!db) return;
                try { const r = await db.rpc('daftar_spesialis'); if (!r.error) SPES = r.data || []; else console.warn('daftar_spesialis', r.error.message); } catch (e) { console.warn(e) }
                renderSpesialis();
            }
            function renderSpesialis() {
                const box = $('spList'); if (!box) return;
                const kw = KATA[svc()] || [];
                const cocok = (SPES || []).filter(x => {
                    const l = (Array.isArray(x.spes) ? x.spes : []).map(z => String((z && z.nama) || z).toLowerCase());
                    return !l.length || l.some(t => kw.some(k => t.includes(k)));
                }).sort((a, b) => (a.beban / (a.kuota || 5)) - (b.beban / (b.kuota || 5)) || (b.rating || 0) - (a.rating || 0));
                const cur = root.querySelector('input[name="sp"]:checked');
                const pilih = cur && cur.dataset.id ? cur.dataset.id : null;
                box.innerHTML = cocok.map(x => {
                    const penuh = x.beban >= (x.kuota || 5);
                    const lbl = penuh ? 'Penuh' : x.beban === 0 ? '0 tugas (Sangat Siap)' : x.beban + ' tugas ' + (x.beban >= (x.kuota || 5) - 1 ? '(Hampir Penuh)' : '(Longgar)');
                    return '<label class="spec' + (penuh ? ' off' : '') + '" style="' + (penuh ? 'opacity:.55;cursor:not-allowed' : '') + '"><input type="radio" name="sp" value="' + escH(x.nama) + '" data-id="' + escH(x.id) + '"' + (penuh ? ' disabled' : '') + (pilih === x.id && !penuh ? ' checked' : '') + '><span class="rd"></span>' +
                        '<div class="sb"><b>' + escH(x.nama) + '</b><span class="chip">' + (x.beban === 0 ? IC_BOLT : IC_OK) + escH(lbl) + '</span></div>' +
                        '<div class="sr"><b>' + IC_STAR + (x.rating != null ? Number(x.rating).toFixed(2) : 'Baru') + '</b><span>' + IC_CLK + (x.selesai ? x.selesai + ' order' : 'Tersedia') + '</span></div></label>';
                }).join('');
                if (!root.querySelector('input[name="sp"]:checked')) root.querySelector('input[name="sp"]').checked = true;
            }
            const estSimpan = () => $('est').textContent + (kodeKupon ? ' (kupon ' + kodeKupon + ')' : '');
            function kuponMsg(t, ok) { const e = $('kuponMsg'); e.textContent = t; e.style.color = ok ? '#0f766e' : '#dc2626'; e.style.display = t ? 'block' : 'none'; }
            $('kuponBtn').addEventListener('click', async () => {
                const kode = $('kupon').value.trim().toUpperCase();
                if (!kode) { diskonPct = 0; kodeKupon = ''; refresh(); return kuponMsg('', true); }
                if (!db) return kuponMsg(DB_BELUM, false);
                const { data: { session } } = await db.auth.getSession();
                if (!session) return kuponMsg('Masuk dulu untuk memakai kupon.', false);
                $('kuponBtn').disabled = true;
                try {
                    // Server memeriksa: kode milik mitra, belum pernah dipakai akun ini, bukan kode sendiri
                    const { data, error } = await db.rpc('cek_kupon', { p_kode: kode });
                    if (error) throw error;
                    if (!data || !data.ok) { diskonPct = 0; kodeKupon = ''; refresh(); return kuponMsg((data && data.pesan) || 'Kode kupon tidak valid.', false); }
                    diskonPct = data.diskon; kodeKupon = kode; refresh();
                    kuponMsg('Kupon ' + kode + ' dipakai: diskon ' + diskonPct + '% untuk pesanan ini (khusus pembeli pertama).', true);
                } catch (e) { kuponMsg('Gagal memeriksa kupon: ' + e.message, false); }
                finally { $('kuponBtn').disabled = false; }
            });
            $('kupon').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('kuponBtn').click(); } });
            root.querySelectorAll('input[name="svc"]').forEach(r => r.addEventListener('change', () => { refresh(); renderSpesialis(); }));
            muatSpesialis();
            refresh();

            // Unggah berkas
            const up = $('up'), file = $('file');
            const pick = f => {
                if (!f) return;
                if (f.size > 25 * 1024 * 1024) { showErr('Ukuran file maksimal 25 MB.'); return; }
                $('upT').textContent = f.name;
                $('upS').textContent = (f.size / 1024 / 1024).toFixed(2) + ' MB · klik untuk mengganti';
            };
            up.addEventListener('click', () => file.click());
            up.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
            file.addEventListener('change', () => pick(file.files[0]));
            ['dragenter', 'dragover'].forEach(t => up.addEventListener(t, e => { e.preventDefault(); up.classList.add('over'); }));
            ['dragleave', 'drop'].forEach(t => up.addEventListener(t, e => { e.preventDefault(); up.classList.remove('over'); }));
            up.addEventListener('drop', e => { file.files = e.dataTransfer.files; pick(file.files[0]); });

            function showErr(m) { const el = $('err'); el.textContent = m; el.classList.add('on'); }

            // Kartu konfirmasi pesanan
            const ov = $('ov');
            let waMsg = '';
            const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
            function deadlineText(v) {
                const d = new Date(v), t = new Date(); t.setHours(0, 0, 0, 0);
                const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - t) / 864e5);
                const rel = diff === 0 ? 'Hari ini, ' : diff === 1 ? 'Besok, ' : '';
                const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
                return rel + d.getDate() + ' ' + MON[d.getMonth()] + ' (' + hm + ' WIB)';
            }
            function openConfirm(msg, oid) {
                const now = new Date();
                const id = 'EDU-ORD-' + now.getFullYear() + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(oid).padStart(3, '0');
                $('okId').textContent = '#' + id;
                $('okSvc').textContent = svc() === 'Perbaikan Kata' ? 'Perbaikan Kata & Paraphrase' : svc();
                $('okDl').textContent = deadlineText($('dl').value);
                $('okEst').textContent = $('est').textContent.replace(' - ', ' – ');
                $('okFile').textContent = file.files[0] ? file.files[0].name : 'Tanpa berkas (opsional)';
                waMsg = '[#' + id + ']\n' + msg;
                ov.hidden = false;
                $('okWa').focus();
            }
            const closeConfirm = () => { ov.hidden = true; };
            $('okEdit').addEventListener('click', closeConfirm);
            ov.addEventListener('click', e => { if (e.target === ov) closeConfirm(); });
            root.addEventListener('keydown', e => { if (e.key === 'Escape') closeConfirm(); });
            $('okWa').addEventListener('click', () => {
                savedId = null; savedPath = null; savedFile = null;
                diskonPct = 0; kodeKupon = ''; $('kupon').value = ''; $('kupon').disabled = false; $('kuponBtn').disabled = false; kuponMsg('', true); refresh();
                window.open('https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(waMsg), '_blank', 'noopener');
            });

            // Kirim pesanan -> simpan ke Supabase -> lanjut via WhatsApp
            $('send').addEventListener('click', async () => {
                $('err').classList.remove('on');
                const judul = $('judul').value.trim(), dl = $('dl').value, wa = $('wa').value.replace(/\D/g, '');
                if (!judul) { showErr('Judul / topik tugas wajib diisi.'); $('judul').focus(); return; }
                if (berkasWajib() && !file.files[0]) { showErr('Silakan unggah berkas tugas terlebih dahulu.'); return; }
                if (!dl) { showErr('Deadline wajib diisi.'); $('dl').focus(); return; }
                if (wa.length < 9) { showErr('Masukkan nomor WhatsApp aktif yang valid.'); $('wa').focus(); return; }
                if (!db) { showErr(DB_BELUM); return; }
                const { data: { session } } = await db.auth.getSession();
                if (!session) { showErr('Silakan masuk atau daftar dulu sebelum memesan.'); return; }
                const { data: pf } = await db.from('profiles').select('nama,no_hp,jenjang,kampus,jurusan').eq('id', session.user.id).maybeSingle();
                if (!profilLengkap(pf)) { showErr('Akun belum terverifikasi. Lengkapi Nama Lengkap, No. WhatsApp, Jenjang, Sekolah / Kampus, dan Jurusan di Profil Saya dulu.'); location.hash = ''; bukaAkun('profil'); return; }
                const spEl = root.querySelector('input[name="sp"]:checked'), sp = spEl.value, spId = spEl.dataset.id || null;
                const msg = ['Halo EduService, saya ingin memesan jasa:',
                    '• Jasa: ' + svc(), '• Judul: ' + judul, '• Spesialis: ' + sp,
                    '• Deadline: ' + dl.replace('T', ' ') + ' WIB', '• Berkas: ' + (file.files[0] ? file.files[0].name : 'Tidak ada (opsional)'),
                    '• Catatan: ' + ($('catatan').value.trim() || '-'), '• No. WA: +62' + wa.replace(/^0/, ''),
                    '• Estimasi: ' + estSimpan()].join('\n');
                const btn = $('send'); btn.disabled = true;
                let path = null, baru = false;
                try {
                    const f = file.files[0] || null;
                    baru = !!f && (!savedId || f !== savedFile);
                    if (!f) path = null;
                    else if (baru) {
                        path = session.user.id + '/' + Date.now() + '-' + f.name.replace(/[^\w.\-]+/g, '_');
                        const up1 = await db.storage.from('berkas').upload(path, f);
                        if (up1.error) throw up1.error;
                    } else path = savedPath;
                    const isi = {
                        layanan: svc(), judul: judul, catatan: $('catatan').value.trim() || null,
                        spesialis_pilihan: sp, ...(spId ? { spesialis_pilih_id: spId } : {}), deadline: new Date(dl).toISOString(),
                        no_wa: '+62' + wa.replace(/^0/, ''), file_url: path, estimasi: estSimpan()
                    };
                    let rowId;
                    if (savedId) {
                        // Pesanan yang sama diedit: perbarui barisnya, jangan buat pesanan ganda
                        const { error } = await db.from('pesanan').update(isi).eq('id', savedId);
                        if (error) { if (baru) await db.storage.from('berkas').remove([path]); throw error; }
                        if (baru && savedPath) await db.storage.from('berkas').remove([savedPath]);
                        rowId = savedId;
                    } else {
                        const { data: row, error } = await db.from('pesanan').insert(Object.assign({ referral_kode: REF || null, kupon_kode: kodeKupon || null }, isi)).select('id').single();
                        if (error) { await db.storage.from('berkas').remove([path]); throw error; }
                        rowId = row.id;
                    }
                    savedId = rowId; savedPath = path; savedFile = f;
                    if (kodeKupon) { $('kupon').disabled = true; $('kuponBtn').disabled = true; }
                    openConfirm(msg, rowId);
                } catch (e) {
                    showErr('Pesanan gagal disimpan: ' + e.message);
                } finally { btn.disabled = false; }
            });
        })(orderRoot);


        // Tombol "Pesan Sekarang" pada paket terfavorit: pilih jasa yang sesuai di form pemesanan
        homeRoot.querySelectorAll('[data-svc]').forEach(a => a.addEventListener('click', () => {
            const r = orderRoot.querySelector('input[name="svc"][value="' + a.dataset.svc + '"]');
            if (r) { r.checked = true; r.dispatchEvent(new Event('change')); }
        }));

        // Status masuk (sengaja tidak disimpan: setiap halaman dibuka selalu mulai dalam keadaan belum masuk)
        const homePage = homeRoot.querySelector('.page');
        const nuMenu = homeRoot.getElementById('nuMenu');
        function setAuth(on) {
            homePage.classList.toggle('in', on);
            nuMenu.classList.remove('open');
        }
        homeRoot.getElementById('nuBtn').addEventListener('click', e => {
            e.stopPropagation();
            nuMenu.classList.toggle('open');
        });
        homeRoot.getElementById('nuOut').addEventListener('click', () => {
            setAuth(false); akunReset();
            if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
            if (db) setOffline().then(() => db.auth.signOut()).catch(() => { });
        });
        nuMenu.addEventListener('click', e => e.stopPropagation());
        homeRoot.getElementById('nuClose').addEventListener('click', () => nuMenu.classList.remove('open'));
        homeRoot.addEventListener('keydown', e => { if (e.key === 'Escape') nuMenu.classList.remove('open'); });
        homePage.addEventListener('click', () => nuMenu.classList.remove('open'));

        // Fungsi halaman login: tab Email/Nomor HP + tampilkan kata sandi
        (function (root) {
            const tabs = root.querySelectorAll('.tab');
            tabs.forEach(tab => tab.addEventListener('click', () => {
                tabs.forEach(t => t.classList.toggle('on', t === tab));
                root.querySelectorAll('.panel').forEach(p => p.hidden = p.id !== tab.dataset.target);
                const hpMode = tab.dataset.target === 'phonePanel';
                root.getElementById('pwBlock').hidden = hpMode;
                root.getElementById('lBtnT').textContent = hpMode ? 'Kirim Kode OTP' : 'Masuk ke Dashboard';
                root.getElementById('lBtnArrow').style.display = hpMode ? 'none' : '';
                root.getElementById('lBtn').style.marginTop = hpMode ? '22px' : '';
                root.getElementById('lErr').style.display = 'none';
            }));
            const pw = root.getElementById('password');
            root.getElementById('eyeBtn').addEventListener('click', () => {
                pw.type = pw.type === 'password' ? 'text' : 'password';
            });
        })(loginRoot);

        // ===== Halaman daftar (Email & Nomor HP) =====
        const registerRoot = mount('view-register', 'tpl-register');
        bindInfo(registerRoot);
        function setUser(name, sub) {
            const ini = name.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || 'U';
            const q = (sel, fn) => homeRoot.querySelectorAll(sel).forEach(fn);
            q('.nu-t b, .pp-n b', e => e.textContent = name);
            q('.nu-t small, .pp-n small', e => e.textContent = sub);
            q('.nu-av, .pp-av', e => e.textContent = ini);
            terapkanFoto();
        }
        function terapkanFoto() {
            homeRoot.querySelectorAll('.nu-av, .pp-av').forEach(e => {
                if (FOTO) { e.style.backgroundImage = 'url("' + FOTO.url + '")'; e.style.backgroundSize = 'cover'; e.style.backgroundPosition = 'center'; e.textContent = ''; }
                else { e.style.backgroundImage = ''; e.style.backgroundSize = ''; e.style.backgroundPosition = ''; }
            });
        }
        (function (root) {
            const $ = id => root.getElementById(id);
            const tabs = root.querySelectorAll('.tab');
            const T = {
                rEmail: ['Buat Akun EduService', 'Pilih metode pendaftaran yang paling nyaman dan instan untuk Anda', false],
                rPhone: ['Daftar dengan Nomor HP', 'Gunakan nomor ponsel yang terdaftar di Telegram untuk verifikasi instan lewat Kode OTP.', true]
            };
            let active = 'rEmail', timer = null;
            const err = m => { const e = $('rErr'); e.textContent = m || ''; e.classList.toggle('on', !!m); };

            function startTimer() {
                clearInterval(timer);
                let n = 60;
                $('rTm').innerHTML = 'Kirim ulang dalam <b id="rSec">' + n + '</b> detik';
                timer = setInterval(() => {
                    n--;
                    if (n > 0) { $('rSec').textContent = n; return; }
                    clearInterval(timer);
                    $('rTm').innerHTML = '<button type="button" id="rResend">Kirim ulang kode</button>';
                    $('rResend').addEventListener('click', () => kirimKode());
                }, 1000);
            }
            tabs.forEach(tab => tab.addEventListener('click', () => {
                active = tab.dataset.target;
                tabs.forEach(t => t.classList.toggle('on', t === tab));
                root.querySelectorAll('.panel').forEach(p => p.hidden = p.id !== active);
                $('rgT').textContent = T[active][0];
                $('rgS').textContent = T[active][1];
                $('rgT').classList.toggle('big', T[active][2]);
                err('');
            }));

            // tampilkan/sembunyikan kata sandi
            root.querySelectorAll('[data-eye]').forEach(b => b.addEventListener('click', () => {
                const i = $(b.dataset.eye); i.type = i.type === 'password' ? 'text' : 'password';
            }));

            // kekuatan kata sandi
            $('rPw').addEventListener('input', e => {
                const v = e.target.value;
                let sc = 0;
                if (v.length >= 8) sc++;
                if (/[a-z]/.test(v) && /[A-Z]/.test(v)) sc++;
                if (/\d/.test(v)) sc++;
                if (/[^A-Za-z0-9]/.test(v)) sc++;
                const lv = !v ? 0 : sc <= 1 ? 1 : sc <= 3 ? 2 : 3;
                const L = ['-', 'Lemah', 'Sedang', 'Kuat'], C = ['#ef4444', '#ef4444', '#f59e0b', '#16a34a'], W = ['0', '33%', '66%', '100%'];
                $('rSt').textContent = 'Kekuatan: ' + L[lv];
                $('rBar').style.width = W[lv]; $('rBar').style.background = C[lv];
            });

            // metode verifikasi nomor HP
            root.querySelectorAll('input[name="mtd"]').forEach(r => r.addEventListener('change', () => {
                const otp = root.querySelector('input[name="mtd"]:checked').value === 'otp';
                $('otpBox').hidden = !(otp && otpStage === 1); $('pinBox').hidden = otp;
            }));

            // kotak OTP: pindah otomatis antar digit
            const obs = [...root.querySelectorAll('.ob')];
            obs.forEach((b, i) => {
                b.addEventListener('input', () => { b.value = b.value.replace(/\D/g, ''); if (b.value && obs[i + 1]) obs[i + 1].focus(); });
                b.addEventListener('keydown', e => { if (e.key === 'Backspace' && !b.value && obs[i - 1]) obs[i - 1].focus(); });
                b.addEventListener('paste', e => {
                    const d = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6);
                    if (!d) return; e.preventDefault();
                    [...d].forEach((c, k) => obs[k].value = c); obs[Math.min(d.length, 5)].focus();
                });
            });

            // ===== OTP nomor HP lewat bot Telegram =====
            let otpStage = 0, busy = false, hpKirim = '';
            const kodeHp = () => obs.map(o => o.value).join('');
            const tgBox = $('rTg'), tgMsg = $('rTgMsg'), tgLink = $('rTgLink');

            async function kirimKode() {
                const hp = $('rHp').value.trim();
                if (hp.replace(/\D/g, '').length < 9) return err('Masukkan nomor ponsel yang valid.');
                if (busy) return; busy = true; err('');
                const btn = $('rGo'); btn.disabled = true;
                try {
                    const d = await fnCall('telegram-otp-start', { phone: hp });
                    otpStage = 1; hpKirim = hp;
                    obs.forEach(o => o.value = '');
                    tgBox.hidden = false;
                    $('otpBox').hidden = false; // kotak kode baru muncul setelah tombol Daftar ditekan
                    if (d.sent) {
                        tgLink.hidden = true;
                        tgMsg.textContent = 'Kode sudah dikirim ke Telegram Anda. Masukkan 6 digit di kotak verifikasi.';
                        obs[0].focus();
                    } else {
                        tgLink.hidden = false; tgLink.href = d.link;
                        tgMsg.textContent = 'Buka bot Telegram, tekan Start, lalu bagikan nomor HP. Kode 6 digit akan dikirim di sana.';
                    }
                    startTimer();
                } catch (e) { err(e.message); }
                finally { busy = false; btn.disabled = false; }
            }

            async function verifikasiHp() {
                const c = kodeHp();
                if (c.length !== 6) return err('Masukkan 6 digit kode verifikasi.');
                if (busy) return; busy = true; err('');
                const btn = $('rGo'); btn.disabled = true;
                try {
                    const d = await fnCall('telegram-otp-verify', { phone: hpKirim, code: c, nama: $('rNamaHp').value.trim() });
                    const { data, error } = await db.auth.verifyOtp({ token_hash: d.token_hash, type: d.type });
                    if (error) throw error;
                    const prof = await ambilProfil(data.user);
                    if (prof.peran !== 'klien') { await db.auth.signOut(); throw new Error('Akun ini terdaftar sebagai ' + prof.peran + '. Gunakan portal ' + prof.peran + '.'); }
                    tampilMasuk(data.user, prof); selesaiMasuk();
                } catch (e) { err(e.message || 'Kode salah atau kedaluwarsa.'); }
                finally { busy = false; btn.disabled = false; }
            }

            async function daftarHp() {
                if (root.querySelector('input[name="mtd"]:checked').value !== 'otp')
                    return err('Metode Kata Sandi/PIN untuk nomor HP belum tersedia. Pilih Kode OTP Instan atau daftar lewat tab Email.');
                if ($('rNamaHp').value.trim().length < 2) return err('Nama lengkap atau nama samaran wajib diisi.');
                if (!$('rTerm').checked) return err('Centang persetujuan Syarat & Ketentuan terlebih dahulu.');
                if (!db) return err(DB_BELUM);
                if (otpStage === 0 || $('rHp').value.trim() !== hpKirim) return kirimKode();
                return verifikasiHp();
            }

            // otomatis verifikasi saat 6 digit terisi (ketik atau tempel)
            const cekPenuh = () => { if (otpStage === 1 && !busy && obs.every(o => o.value)) verifikasiHp(); };
            $('otpBox').addEventListener('input', cekPenuh);
            $('otpBox').addEventListener('paste', () => setTimeout(cekPenuh, 0));

            // kirim pendaftaran
            $('rGo').addEventListener('click', async () => {
                err('');
                if (active !== 'rEmail') return daftarHp();
                const name = $('rNama').value.trim(), mail = $('rMail').value.trim(), p1 = $('rPw').value, p2 = $('rPw2').value;
                if (name.length < 2) return err('Nama lengkap atau nama samaran wajib diisi.');
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return err('Masukkan alamat email yang valid.');
                if (p1.length < 8) return err('Kata sandi minimal 8 karakter.');
                if (p1 !== p2) return err('Konfirmasi kata sandi tidak sama.');
                if (!$('rTerm').checked) return err('Centang persetujuan Syarat & Ketentuan terlebih dahulu.');
                if (!db) return err(DB_BELUM);
                const btn = $('rGo'); btn.disabled = true;
                try {
                    const { data, error } = await db.auth.signUp({ email: mail, password: p1, options: { data: { nama: name } } });
                    if (error) return err('Pendaftaran gagal: ' + error.message);
                    if (data.user && data.user.identities && data.user.identities.length === 0) return err('Email sudah terdaftar. Silakan masuk.');
                    if (!data.session) { alert('Pendaftaran berhasil! Cek email Anda untuk konfirmasi, lalu masuk.'); location.hash = '#masuk'; return; }
                    tampilMasuk(data.user, { nama: name }); selesaiMasuk();
                } finally { btn.disabled = false; }
            });
        })(registerRoot);

        // Kirim form login -> kembali ke halaman depan dalam status sudah masuk
        const lErr = m => { const e = loginRoot.getElementById('lErr'); e.textContent = m || ''; e.style.color = '#dc2626'; e.style.display = m ? 'block' : 'none'; };
        const lInfo = m => { const e = loginRoot.getElementById('lErr'); e.textContent = m; e.style.color = '#2563eb'; e.style.display = 'block'; };
        // Setelah masuk atau daftar selalu kembali ke halaman depan (akun tampil di pojok); pesan dibuka dengan klik tombol Pesan
        let SESI_SIAP = !db;
        function selesaiMasuk() { location.hash = '#home'; }
        // Masuk dengan nomor HP: kode OTP dikirim lewat bot Telegram
        let lStage = 0, lHp = '', lBusy = false;
        async function masukHp() {
            if (!db) return lErr(DB_BELUM);
            if (lBusy) return;
            const hp = loginRoot.getElementById('phone').value.trim();
            if (hp.replace(/\D/g, '').length < 9) return lErr('Masukkan nomor HP yang valid.');
            const btn = loginRoot.querySelector('#loginForm .submit');
            lBusy = true; btn.disabled = true;
            try {
                if (lStage === 0 || hp !== lHp) {
                    const d = await fnCall('telegram-otp-start', { phone: hp });
                    lStage = 1; lHp = hp;
                    loginRoot.getElementById('lCodeWrap').hidden = false;
                    const link = loginRoot.getElementById('lTgLink'), msg = loginRoot.getElementById('lTgMsg');
                    if (d.sent) { link.hidden = true; msg.textContent = 'Kode sudah dikirim ke Telegram Anda.'; }
                    else { link.hidden = false; link.href = d.link; msg.textContent = 'Buka bot Telegram, tekan Start, lalu bagikan nomor HP. Kode akan dikirim di sana.'; }
                    loginRoot.getElementById('lBtnT').textContent = 'Verifikasi & Masuk';
                    loginRoot.getElementById('lCode').focus();
                    return;
                }
                const code = loginRoot.getElementById('lCode').value.replace(/\D/g, '');
                if (code.length !== 6) return lErr('Masukkan 6 digit kode verifikasi.');
                const d = await fnCall('telegram-otp-verify', { phone: hp, code });
                const { data, error } = await db.auth.verifyOtp({ token_hash: d.token_hash, type: d.type });
                if (error) throw error;
                const prof = await ambilProfil(data.user);
                if (prof.peran !== 'klien') { await db.auth.signOut(); throw new Error('Akun ini terdaftar sebagai ' + prof.peran + '. Gunakan portal ' + prof.peran + '.'); }
                tampilMasuk(data.user, prof); selesaiMasuk();
            } catch (e) { lErr(e.message || 'Gagal masuk, coba lagi.'); }
            finally { lBusy = false; btn.disabled = false; }
        }
        loginRoot.getElementById('loginForm').addEventListener('submit', async e => {
            e.preventDefault();
            lErr('');
            if (!loginRoot.getElementById('phonePanel').hidden) return masukHp();
            const mail = loginRoot.getElementById('email').value.trim(), pw = loginRoot.getElementById('password').value;
            if (!mail || !pw) return lErr('Isi email dan kata sandi.');
            if (!db) return lErr(DB_BELUM);
            const btn = loginRoot.querySelector('#loginForm .submit'); btn.disabled = true;
            try {
                const { data, error } = await db.auth.signInWithPassword({ email: mail, password: pw });
                if (error) return lErr('Email atau kata sandi salah.');
                const prof = await ambilProfil(data.user);
                if (prof.peran !== 'klien') { await db.auth.signOut(); return lErr('Akun ini terdaftar sebagai ' + prof.peran + '. Gunakan portal ' + prof.peran + '.'); }
                tampilMasuk(data.user, prof); selesaiMasuk();
            } finally { btn.disabled = false; }
        });

        // ===== Lupa kata sandi =====
        loginRoot.getElementById('lForgot').addEventListener('click', async e => {
            e.preventDefault(); lErr('');
            const mail = loginRoot.getElementById('email').value.trim();
            if (!mail) return lErr('Isi alamat email Anda di kolom Email, lalu klik Lupa Kata Sandi? lagi.');
            if (EMAIL_HP.test(mail)) return lErr('Akun nomor HP tidak memakai kata sandi. Masuk lewat tab Nomor HP.');
            if (!db) return lErr(DB_BELUM);
            const opt = /^https?:$/.test(location.protocol) ? { redirectTo: location.origin + location.pathname } : {};
            const { error } = await db.auth.resetPasswordForEmail(mail, opt);
            if (error) return lErr('Gagal mengirim tautan: ' + error.message);
            lInfo('Jika email terdaftar, tautan untuk mengatur ulang kata sandi sudah dikirim. Cek kotak masuk atau folder spam.');
        });
        const pwBox = document.createElement('div');
        pwBox.hidden = true;
        pwBox.style.cssText = 'position:fixed;inset:0;z-index:10001;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px';
        const pwIn = 'width:100%;height:40px;border:1.5px solid #d1d5db;border-radius:8px;padding:0 12px;font:400 14px \'Plus Jakarta Sans\',sans-serif;margin-top:10px;box-sizing:border-box';
        pwBox.innerHTML = `<div style="background:#fff;color:#111827;border-radius:14px;max-width:380px;width:100%;padding:22px;font-family:'Plus Jakarta Sans',sans-serif">
<h3 style="margin:0 0 4px;font-size:18px">Atur Kata Sandi Baru</h3><p style="margin:0;font-size:13px;color:#4b5563">Masukkan kata sandi baru untuk akun Anda.</p>
<input id="rp1" type="password" placeholder="Minimal 8 karakter" autocomplete="new-password" style="${pwIn}"><input id="rp2" type="password" placeholder="Ulangi kata sandi baru" autocomplete="new-password" style="${pwIn}">
<p id="rpMsg" style="font-size:12.5px;min-height:18px;margin:10px 0 0"></p>
<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px"><button type="button" id="rpBatal" style="border:none;background:#f3f4f6;border-radius:8px;padding:9px 14px;font:600 13px 'Plus Jakarta Sans',sans-serif;cursor:pointer">Batal</button><button type="button" id="rpOk" style="border:none;background:#1f2a60;color:#fff;border-radius:8px;padding:9px 16px;font:600 13px 'Plus Jakarta Sans',sans-serif;cursor:pointer">Simpan</button></div></div>`;
        document.body.appendChild(pwBox);
        const rpMsg = (t, ok) => { const m = pwBox.querySelector('#rpMsg'); m.textContent = t; m.style.color = ok ? '#0f766e' : '#dc2626'; };
        pwBox.querySelector('#rpBatal').addEventListener('click', () => { pwBox.hidden = true; });
        pwBox.querySelector('#rpOk').addEventListener('click', async () => {
            const a = pwBox.querySelector('#rp1').value, b = pwBox.querySelector('#rp2').value;
            if (a.length < 8) return rpMsg('Kata sandi minimal 8 karakter.', false);
            if (a !== b) return rpMsg('Konfirmasi kata sandi tidak sama.', false);
            const { error } = await db.auth.updateUser({ password: a });
            if (error) return rpMsg('Gagal: ' + error.message, false);
            rpMsg('Kata sandi berhasil diganti.', true);
            setTimeout(() => { pwBox.hidden = true; pwBox.querySelector('#rp1').value = ''; pwBox.querySelector('#rp2').value = ''; rpMsg('', true); }, 1200);
        });
        if (db) db.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') { try { sessionStorage.setItem('edu_aktif', '1'); } catch (e) { } pwBox.hidden = false; } });

        // ===== Notifikasi Tugas Cepat (menu akun) =====
        const notifSw = homeRoot.querySelector('.pp-nt input');
        function syncNotif(user) { if (notifSw) notifSw.checked = !((user.user_metadata || {}).notif_tugas === false); }
        function cekStatusBaru() {
            try {
                if (!AKUN) return;
                const k = 'edu_st_' + AKUN.user.id, prev = JSON.parse(localStorage.getItem(k) || 'null'), now = {};
                AKUN.pesanan.forEach(o => { now[o.id] = o.status; });
                localStorage.setItem(k, JSON.stringify(now));
                if (!prev || (AKUN.user.user_metadata || {}).notif_tugas === false) return;
                if (!('Notification' in window) || Notification.permission !== 'granted') return;
                AKUN.pesanan.forEach(o => { if (prev[o.id] && prev[o.id] !== o.status) new Notification('Status pesanan berubah', { body: o.judul + ': ' + ((STATUS_K[o.status] || [o.status])[0]) }); });
            } catch (e) { }
        }
        if (notifSw) notifSw.addEventListener('change', async () => {
            const on = notifSw.checked;
            if (on && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch (e) { } }
            if (!db) return;
            const { error } = await db.auth.updateUser({ data: { notif_tugas: on } });
            if (error) { notifSw.checked = !on; alert('Gagal menyimpan pengaturan notifikasi: ' + error.message); }
        });

        // ===== Login dengan Google =====
        // Tempel Client ID dari Google Cloud (menu Klien) di sini
        const GOOGLE_CLIENT_ID = '303273658205-auhank1il2a4l6amrq0amlhbroujgi4g.apps.googleusercontent.com';

        async function onGoogleCredential(resp) {
            if (!db) return alert(DB_BELUM);
            try {
                const { data, error } = await db.auth.signInWithIdToken({ provider: 'google', token: resp.credential });
                if (error) throw error;
                const prof = await ambilProfil(data.user);
                if (prof.peran !== 'klien') { await db.auth.signOut(); throw new Error('Akun ini terdaftar sebagai ' + prof.peran); }
                tampilMasuk(data.user, prof);
                selesaiMasuk();
            } catch (err) {
                alert('Login Google gagal: ' + err.message);
            }
        }

        let gisReady = false;
        function initGoogle() {
            if (gisReady) return;
            google.accounts.id.initialize({
                client_id: GOOGLE_CLIENT_ID,
                callback: onGoogleCredential
            });
            gisReady = true;
        }

        // Tombol resmi Google dipasang menggantikan tombol "Masuk Instan dengan Google" / "Daftar Cepat dengan Google"
        function renderGoogleButtons() {
            if (!gisReady) return;
            [[loginRoot, 'signin_with'], [registerRoot, 'signup_with']].forEach(([root, text]) => {
                const btn = root.querySelector('.google');
                if (!btn) return;
                let slot = root.querySelector('.g-slot');
                if (!slot) {
                    slot = document.createElement('div');
                    slot.className = 'g-slot';
                    slot.style.cssText = 'display:flex;justify-content:center;min-height:44px;margin-top:' + getComputedStyle(btn).marginTop;
                    btn.after(slot);
                }
                const w = Math.round(slot.getBoundingClientRect().width);
                if (w < 10 || slot.dataset.w === String(w)) return; // halaman sedang tersembunyi / ukuran sama
                slot.innerHTML = '';
                google.accounts.id.renderButton(slot, {
                    type: 'standard', theme: 'outline', size: 'large', shape: 'rectangular',
                    text: text, logo_alignment: 'center', locale: 'id',
                    width: Math.max(200, Math.min(400, w))
                });
                slot.dataset.w = String(w);
                btn.style.display = 'none';
            });
        }
        window.addEventListener('resize', renderGoogleButtons);

        // Tunggu library Google selesai dimuat
        (function waitGoogle(n) {
            if (window.google && google.accounts && google.accounts.id) { initGoogle(); renderGoogleButtons(); }
            else if (n > 0) setTimeout(() => waitGoogle(n - 1), 300);
        })(50);

        // Pulihkan status masuk bila sesi Supabase masih aktif
        if (db) db.auth.getSession().then(async ({ data }) => {
            const u = data.session && data.session.user; if (!u) return;
            let lupa = false;
            try { lupa = !RECOVERY && localStorage.getItem('edu_ingat') === '0' && !sessionStorage.getItem('edu_aktif'); } catch (e) { }
            if (lupa) { await db.auth.signOut({ scope: 'local' }); return; }
            const prof = await ambilProfil(u);
            if (prof.peran === 'klien') tampilMasuk(u, prof, true);
        }).catch(() => { }).finally(() => { SESI_SIAP = true; route(); });

        /* ===== Menu akun: Profil & Kartu Pelajar, Pesanan Aktif, Riwayat Transaksi & Invoice ===== */
        let AKUN = null;
        const eh = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const rp = n => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
        const tglID = (d, jam) => d ? new Date(d).toLocaleString('id-ID', jam ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
        const kodeBln = o => String(o.dibuat).slice(0, 7).replace('-', '') + '-' + String(o.id).padStart(3, '0');
        const noOrd = o => 'EDU-ORD-' + kodeBln(o), noInv = o => 'INV-' + kodeBln(o);
        const namaBerkas = pt => pt ? String(pt).split('/').pop().replace(/^(hasil-\d+-)?\d+-/, '') : '';
        const inisialNama = n => String(n || 'U').trim().split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase();
        const sisaWaktu = d => { const ms = new Date(d) - Date.now(); if (isNaN(ms)) return ''; if (ms <= 0) return 'lewat tenggat'; const m = Math.floor(ms / 60000), h = Math.floor(m / 60), dd = Math.floor(h / 24); return dd > 0 ? 'sisa ' + dd + ' hari ' + (h % 24) + ' jam' : 'sisa ' + h + ' jam ' + (m % 60) + ' menit'; };
        const STATUS_K = { menunggu: ['Menunggu Penugasan', 'wait'], dikerjakan: ['Sedang Dikerjakan', 'run'], revisi: ['Dalam Revisi', 'rev'], selesai: ['Selesai', 'ok'], batal: ['Dibatalkan', 'off'] };
        const TAHAP_K = ['Diterima', 'Pengerjaan', 'Selesai']; // dibaca otomatis dari kolom pesanan.status yang diubah portal karyawan
        const SEL_PESANAN = 'id,layanan,judul,catatan,status,progres,deadline,dibuat,estimasi,file_url,hasil_url,harga,status_bayar,dikonfirmasi,rating,spesialis_id';
        const aktifSaja = () => AKUN.pesanan.filter(o => o.status !== 'selesai' && o.status !== 'batal');

        const modalAkun = document.createElement('div');
        modalAkun.id = 'akunModal'; modalAkun.hidden = true;
        modalAkun.innerHTML = `<style>
#akunModal{position:fixed;inset:0;z-index:9999;background:rgba(17,24,39,.55);display:flex;align-items:flex-start;justify-content:center;padding:3vh 12px;overflow:auto;font-family:'Plus Jakarta Sans',system-ui,sans-serif;color:#111827}
#akunModal[hidden]{display:none}
#akunModal .ak-p{background:#fff;border-radius:18px;width:min(560px,100%);box-shadow:0 20px 48px rgba(17,24,39,.35);overflow:hidden}
#akunModal .ak-h{display:flex;justify-content:space-between;align-items:center;padding:12px 18px;border-bottom:1px solid #e5e7f0}
#akunModal .ak-h h2{margin:0;font-size:16px}
#akunModal .ak-hl{display:flex;align-items:center;gap:6px;min-width:0}
#akunModal .ak-bk{border:0;background:#f4f6fc;color:#1e4fb8;border-radius:8px;width:26px;height:26px;padding:0;font-size:14px;font-weight:700;line-height:1;cursor:pointer;flex-shrink:0}
#akunModal .ak-bk[hidden]{display:none}
#akunModal .ak-hl.rw{padding-left:10px}
#akunModal .ak-x{border:0;background:#f4f6fc;border-radius:50%;width:30px;height:30px;font-size:14px;cursor:pointer}
#akunModal .ak-b{padding:16px 18px;display:grid;gap:12px}
#akunModal h3{margin:0;font-size:14px}
#akunModal small{color:#6b7280;font-size:12px}
#akunModal .ak-card{background:linear-gradient(135deg,#1e4fb8,#3b9bf0);color:#fff;border-radius:14px;padding:14px 16px}
#akunModal .ak-card small{color:rgba(255,255,255,.8)}
#akunModal .ak-ct{display:flex;justify-content:space-between;align-items:center;font-size:10.5px;letter-spacing:.08em;font-weight:700}
#akunModal .ak-vb{background:rgba(255,255,255,.22);padding:4px 10px;border-radius:99px;font-size:11px;letter-spacing:0}
#akunModal .ak-cm{display:flex;gap:12px;align-items:center;margin:10px 0}
#akunModal .ak-av{width:46px;height:46px;border-radius:50%;background:rgba(255,255,255,.2);border:2px solid rgba(255,255,255,.6);display:grid;place-items:center;font-weight:800;font-size:16px;flex:none}
#akunModal .ak-cn{font-size:16px;font-weight:800}
#akunModal .ak-cg{display:grid;grid-template-columns:repeat(2,1fr);gap:8px 12px}
#akunModal .ak-cg small{display:block;font-size:9px;letter-spacing:.08em}
#akunModal .ak-cg b{font-size:12.5px}
#akunModal .ak-f{display:grid;grid-template-columns:repeat(2,1fr);gap:8px 10px}
#akunModal label{display:block;font-size:11.5px;font-weight:700;margin-bottom:3px}
#akunModal input,#akunModal select{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #e5e7f0;border-radius:8px;font:inherit;font-size:13px;background:#f1f2fb}
#akunModal .ak-btn{background:#3b9bf0;color:#fff;border:0;padding:9px 16px;border-radius:10px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
#akunModal .ak-btn.alt{background:#f4f6fc;color:#1e4fb8}
#akunModal .ak-o{border:1px solid #e5e7f0;border-radius:16px;padding:16px;display:grid;gap:10px}
#akunModal .ak-oh{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
#akunModal .ak-id{font-weight:800;color:#1e4fb8;font-size:13px}
#akunModal .ak-chip{padding:4px 10px;border-radius:99px;font-size:12px;font-weight:700;background:#f4f6fc}
#akunModal .c-wait{background:#fff4e0;color:#b45309}#akunModal .c-run{background:#e0f0ff;color:#1e4fb8}#akunModal .c-rev{background:#ffe8e8;color:#b91c1c}#akunModal .c-ok{background:#dcf7f0;color:#0f766e}#akunModal .c-off{background:#eee;color:#555}
#akunModal .ak-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
#akunModal .ak-g small{display:block}#akunModal .ak-g b{font-size:13px}
#akunModal .ak-g>div{min-width:0}#akunModal .ak-g b{overflow-wrap:anywhere}
#akunModal .ak-ia{display:grid;grid-template-columns:1fr 1fr;gap:12px 20px}#akunModal .ak-ia>div{min-width:0}#akunModal .ak-ia>div:first-child{grid-column:1/-1}#akunModal .ak-ia small{display:block;font-size:11px}#akunModal .ak-ia b{display:block;font-size:12px;line-height:1.4;overflow-wrap:anywhere}
#akunModal .ak-st{display:grid;grid-template-columns:repeat(3,1fr);text-align:center;gap:6px}
#akunModal .ak-s span{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;margin:0 auto 4px;background:#e5e7f0;font-size:12px;font-weight:700}
#akunModal .ak-s.on span{background:#3b9bf0;color:#fff}#akunModal .ak-s.done span{background:#0f766e;color:#fff}
#akunModal .ak-s small{font-size:11px}
#akunModal .ak-sum{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
#akunModal .ak-sum div{background:#f4f6fc;border-radius:14px;padding:14px}#akunModal .ak-sum b{font-size:17px;display:block;margin-top:4px}
#akunModal .ak-tr{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;border:1px solid #e5e7f0;border-radius:14px;padding:14px}
#akunModal .ak-tr.ak-sls{flex-direction:column;align-items:stretch}
#akunModal .ak-aksi{display:flex;flex-direction:column;align-items:flex-start;gap:6px}
#akunModal .ak-garis{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;border-top:1px solid #d1d5e0;padding-top:12px}
#akunModal .ak-sls .ak-chat{border-top:0;padding-top:0}
#akunModal .ak-baris{display:flex;gap:8px;flex-wrap:wrap}
#akunModal .ak-btn.ok{background:#059669;padding:5px 10px;font-size:11.5px;border-radius:8px}#akunModal .ak-btn:disabled{opacity:.55;cursor:default}
#akunModal .ak-btn.kunci{opacity:.5}
#akunModal .ak-hr{display:flex;align-items:center;gap:8px}
#akunModal .ak-rw{background:#f4f6fc;color:#1e4fb8;border:0;padding:6px 12px;border-radius:10px;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
#akunModal .ak-rw[hidden]{display:none}
#akunModal .ak-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 12px}
#akunModal .ak-bar .ak-live{margin-right:auto}
#akunModal .ak-img{display:block;max-width:100%;max-height:220px;border-radius:10px;margin:6px 0;cursor:pointer;background:#f4f6fc;min-height:48px}
#akunModal .ak-ci .ak-clip{padding:8px 12px}
#akunModal .ak-bdg{display:inline-block;background:#dc2626;color:#fff;border-radius:99px;font-size:11px;padding:1px 7px;margin-left:6px}
#akunModal .ak-rwi{display:block;width:100%;text-align:left;background:#f4f6fc;color:#1e4fb8;border:1px solid #e5e7f0;border-radius:12px;padding:12px 14px;margin-top:8px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
#akunModal .ak-rwd{white-space:pre-wrap;background:#f4f6fc;border-radius:10px;padding:8px 10px;margin-top:6px;font-size:13px}
#akunModal .ak-form{display:grid;gap:12px}
#akunModal .ak-form label{font-weight:600;font-size:13px}#akunModal .ak-form small{color:#6b7280}#akunModal .ak-form .ak-err{color:#dc2626}
#akunModal .ak-form textarea,#akunModal .ak-form input[type=file]{width:100%;box-sizing:border-box;border:1px solid #d1d5db;border-radius:10px;padding:10px;font:inherit;font-size:14px}
#akunModal .ak-form textarea{resize:vertical}#akunModal .ak-form textarea:focus{outline:2px solid #3b9bf0;border-color:transparent}
#akunModal .ak-form input[type=file]{border-style:dashed;font-size:13px}
#akunModal .ak-form input::file-selector-button{background:#3b9bf0;color:#fff;border:0;border-radius:8px;padding:6px 12px;margin-right:10px;font:inherit;font-weight:700;cursor:pointer}
#akunModal .ak-kanan{display:flex;gap:8px;justify-content:flex-end}
#akunModal .ak-empty{text-align:center;padding:24px;color:#6b7280;display:grid;gap:12px;justify-items:center}
#akunModal .ak-msg{font-size:13px;margin:0}
#akunModal .ak-live{color:#0f766e;font-weight:700}
#akunModal .ak-av{overflow:hidden}#akunModal .ak-av img{width:100%;height:100%;object-fit:cover;display:block}
#akunModal .ak-avw{position:relative;cursor:pointer;flex:none}
#akunModal .ak-cam{position:absolute;right:-3px;bottom:-3px;width:22px;height:22px;border-radius:50%;background:#fff;display:grid;place-items:center;font-size:11px;box-shadow:0 1px 4px rgba(0,0,0,.3)}
#akunModal .ak-chat{border-top:1px dashed #e5e7f0;padding-top:12px;display:grid;gap:8px}
#akunModal .ak-cl{max-height:260px;overflow:auto;display:grid;gap:8px;padding:4px 2px;align-content:start}
#akunModal .ak-m{max-width:82%;padding:8px 12px;border-radius:14px;background:#f4f6fc;display:grid;gap:2px;font-size:13px}
#akunModal .ak-m b{font-size:11px;color:#1e4fb8}#akunModal .ak-m span{white-space:pre-wrap;word-break:break-word}#akunModal .ak-m small{font-size:10.5px}
#akunModal .ak-m.me{justify-self:end;background:#e0f0ff}
#akunModal .ak-m .ak-fb{display:inline-block;margin:6px 6px 0 0;padding:6px 12px;font-size:12px}
#akunModal .ak-hasil{display:grid;gap:6px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:10px 12px}
#akunModal .ak-hasil small{font-weight:700;color:#0f766e}#akunModal .ak-hasil div{display:flex;gap:6px;flex-wrap:wrap}
#akunModal .ak-ci{display:flex;gap:8px}#akunModal .ak-ci input{flex:1}
@media(max-width:560px){#akunModal .ak-f,#akunModal .ak-sum{grid-template-columns:1fr}#akunModal .ak-b{padding:16px}}
</style><div class="ak-p"><div class="ak-h"><div class="ak-hl" id="ak-hl"><button type="button" class="ak-bk" id="ak-bk" data-aksi="rw-kembali" aria-label="Kembali" hidden>←</button><h2 id="ak-t"></h2></div><div class="ak-hr"><button type="button" class="ak-x" aria-label="Tutup">✕</button></div></div><div class="ak-b" id="ak-b"></div></div>`;
        document.body.appendChild(modalAkun);

        function tutupAkun() { FORM = null; modalAkun.hidden = true; document.body.style.overflow = ''; }
        function akunReset() {
            AKUN = null; tutupAkun(); hentikanLive(); FOTO = null; terapkanFoto();
            const it = homeRoot.querySelectorAll('.pp-i');
            if (it[1]) { it[1].querySelector('.pp-b').style.display = 'none'; it[1].querySelector('small').textContent = 'Belum ada pesanan aktif'; }
            if (it[0]) it[0].querySelector('.pp-b').style.display = 'none';
        }
        function perbaruiMenu() {
            const it = homeRoot.querySelectorAll('.pp-i');
            if (it.length < 3 || !AKUN) return;
            const ak = AKUN.gagal ? [] : aktifSaja(), bp = it[1].querySelector('.pp-b'), sp = it[1].querySelector('small');
            if (ak.length) { bp.style.display = ''; bp.textContent = ak.length + ' Tugas'; sp.textContent = ak.slice(0, 2).map(o => o.judul).join(' & '); }
            else { bp.style.display = 'none'; sp.textContent = AKUN.gagal ? 'Data belum bisa dimuat' : 'Belum ada pesanan aktif'; }
            const bv = it[0].querySelector('.pp-b'); bv.style.display = ''; bv.textContent = profilLengkap(AKUN.prof) ? 'Terverifikasi' : 'Unverified';
        }
        async function muatAkun(user) {
            if (!db) return;
            const view = AKUN && AKUN.view;
            const [p, o] = await Promise.all([
                db.from('profiles').select('nama,no_hp,kampus,jurusan,nim,jenjang').eq('id', user.id).maybeSingle(),
                db.from('pesanan').select(SEL_PESANAN).order('dibuat', { ascending: false })]);
            const e = p.error || o.error;
            AKUN = { user: user, prof: p.data || {}, pesanan: o.data || [], gagal: !!e, pesan: e ? e.message : '', view: view, hasil: {} };
            try {
                const ids = (o.data || []).map(x => x.id);
                if (ids.length) {
                    const hk = await db.from('hasil_kerja').select('pesanan_id,nama_file,path').in('pesanan_id', ids).order('id', { ascending: false });
                    if (!hk.error) (hk.data || []).forEach(r => { (AKUN.hasil[r.pesanan_id] = AKUN.hasil[r.pesanan_id] || []).push(r); });
                }
            } catch (x) { console.warn(x); }
            try {
                AKUN.chatIds = new Set();
                const ids2 = (o.data || []).map(x => x.id);
                if (ids2.length) { const pm = await db.from('pesan').select('pesanan_id').in('pesanan_id', ids2).limit(2000); if (!pm.error) (pm.data || []).forEach(r => AKUN.chatIds.add(r.pesanan_id)); }
            } catch (x) { console.warn(x); }
            await muatFoto(user);
            const fp = (user.user_metadata || {}).foto_path;
            if (fp && !FOTO_SINKRON[user.id]) { FOTO_SINKRON[user.id] = true; db.rpc('simpan_foto', { p_path: fp }).then(() => { }, () => { }); }
            const hp = hpAkun(user);
            if (!e && hp && !AKUN.prof.no_hp) {
                AKUN.prof.no_hp = hp;
                if (!HP_SINKRON[user.id]) {
                    HP_SINKRON[user.id] = true;
                    const pr = AKUN.prof;
                    db.rpc('simpan_profil', { p_nama: pr.nama || (user.user_metadata || {}).nama || hp, p_no_hp: hp, p_kampus: pr.kampus || '', p_jurusan: pr.jurusan || '', p_nim: pr.nim || '', p_jenjang: pr.jenjang || '' }).then(() => { }, () => { });
                }
            }
            if (!e) { cekStatusBaru(); mulaiLive(user); }
            perbaruiMenu();
            if (!e && location.hash === '#pesan') route(); // profil dimuat belakangan: terapkan gerbang pemesanan
        }

        /* --- isi halaman --- */
        function htmlProfil() {
            const pr = AKUN.prof, u = AKUN.user, nama = pr.nama || (u.email || '').split('@')[0];
            const idm = 'EDU-' + String(u.id).replace(/-/g, '').slice(0, 8).toUpperCase(), ok = profilLengkap(pr);
            const v = x => x ? eh(x) : '—';
            const wa = (u.user_metadata && u.user_metadata.sembunyi_wa) ? '•••• •••• ••' : v(pr.no_hp);
            const opt = x => `<option${pr.jenjang === x ? ' selected' : ''}>${x}</option>`;
            return `<div class="ak-card"><div class="ak-ct"><span>EDUSERVICE • KARTU PELAJAR DIGITAL</span><span class="ak-vb">${ok ? '✓ Terverifikasi' : 'Unverified'}</span></div>
<div class="ak-cm"><div class="ak-avw" data-aksi="foto" role="button" title="Ketuk untuk mengganti foto"><div class="ak-av">${FOTO ? `<img src="${eh(FOTO.url)}" alt="Foto profil">` : eh(inisialNama(nama))}</div><span class="ak-cam">📷</span></div><div><div class="ak-cn">${eh(nama)}</div><small>${v(pr.jenjang)} • ${v(pr.kampus)}</small>
<input type="file" id="pf-foto" accept="image/*" hidden><div><small id="pf-fmsg"></small></div></div></div>
<div class="ak-cg"><div><small>JURUSAN</small><b>${v(pr.jurusan)}</b></div><div><small>NIM / NISN</small><b>${v(pr.nim)}</b></div><div><small>ID MEMBER</small><b>${idm}</b></div><div><small>ANGGOTA SEJAK</small><b>${tglID(u.created_at)}</b></div><div><small>EMAIL</small><b>${eh(emailTampil(u.email) || '—')}</b></div><div><small>NO. WHATSAPP</small><b>${wa}</b></div></div></div>
<h3>Lengkapi Data Profil</h3>
${ok ? '' : '<p class="ak-msg" style="color:#b45309;background:#fff4e0;padding:8px 12px;border-radius:10px">Akun belum terverifikasi.</p>'}
<div class="ak-f"><div><label for="pf-nama">Nama Lengkap *</label><input id="pf-nama" value="${eh(pr.nama || '')}"></div><div><label for="pf-hp">No. WhatsApp *</label><input id="pf-hp" inputmode="tel" value="${eh(pr.no_hp || '')}" placeholder="08xxxxxxxxxx"></div>
<div><label for="pf-jenjang">Jenjang *</label><select id="pf-jenjang"><option value="">Pilih jenjang</option>${['SMA/SMK', 'D3', 'S1', 'S2', 'Lainnya'].map(opt).join('')}</select></div><div><label for="pf-kampus">Sekolah / Kampus *</label><input id="pf-kampus" value="${eh(pr.kampus || '')}"></div>
<div><label for="pf-jur">Jurusan *</label><input id="pf-jur" value="${eh(pr.jurusan || '')}"></div><div><label for="pf-nim">NIM / NISN</label><input id="pf-nim" value="${eh(pr.nim || '')}"></div></div>
<div><button type="button" class="ak-btn" data-aksi="simpan">Simpan Profil</button> <span class="ak-msg" id="pf-msg"></span></div>`;
        }
        const tahapOf = o => o.status === 'selesai' ? 4 : (o.status === 'dikerjakan' || o.status === 'revisi') ? 2 : 1; // menunggu=1 Diterima, dikerjakan/revisi=2 Pengerjaan, selesai=semua centang
        const stepper = o => { const pg = tahapOf(o); return `<div class="ak-st">${TAHAP_K.map((t, i) => { const n = i + 1, c = n < pg ? 'done' : n === pg ? 'on' : ''; return `<div class="ak-s ${c}"><span>${n < pg ? '✓' : n}</span><small>${t}</small></div>`; }).join('')}</div>`; };
        const kosongPesan = t => `<div class="ak-empty"><span>${t}</span><button type="button" class="ak-btn" data-aksi="pesan">Pesan Jasa Sekarang</button></div>`;
        let RW = null; // null = daftar pesanan aktif; {daftar:true} = daftar riwayat chat; {id} = satu riwayat chat
        function htmlAktif() {
            if (RW) return htmlRiwayatChat();
            const ak = aktifSaja(), done = AKUN.pesanan.filter(o => o.status === 'selesai' && !tuntas(o));
            let h = ak.length ? ak.map(o => {
                const st = STATUS_K[o.status] || [o.status, '']; return `<div class="ak-o"><div class="ak-oh"><span class="ak-id">#${noOrd(o)}</span><span class="ak-chip c-${st[1]}">${st[0]}</span></div>
<div><h3>${eh(o.judul)}</h3><small>${eh(o.layanan)}${o.catatan ? ' • ' + eh(o.catatan) : ''}</small></div>
${stepper(o)}${o.status === 'menunggu' ? (o.status_bayar !== 'lunas' ? '<small>Pesanan diterima. Selesaikan pembayaran penuh dulu agar pesanan bisa dikerjakan.</small>' : !o.dikonfirmasi ? '<small>Pembayaran lunas. Menunggu konfirmasi admin sebelum dikirim ke tutor.</small>' : '<small>Pesanan Anda sudah dikonfirmasi dan menunggu tutor mengambilnya.</small>') : ''}${o.status === 'revisi' ? '<small>Permintaan revisi Anda sudah masuk ke tutor yang mengerjakan pesanan ini dan sedang diproses.</small>' : ''}
<div class="ak-g"><div><small>Tenggat</small><b>${tglID(o.deadline, true)}</b><small>${sisaWaktu(o.deadline)}</small></div><div><small>Estimasi Biaya</small><b>${eh(o.estimasi || '—')}</b></div><div><small>Dipesan</small><b>${tglID(o.dibuat, true)}</b></div><div><small>Berkas Anda</small><b>${o.file_url ? eh(namaBerkas(o.file_url)) : 'Tidak ada'}</b></div>${o.harga ? `<div><small>Biaya Disepakati</small><b>${rp(o.harga)}</b></div>` : ''}</div><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="ak-btn alt" data-aksi="komplain" data-id="${o.id}">Ajukan Komplain</button>${o.status === 'revisi' && jumlahHasil(o) && CHAT.id === o.id ? `<b style="margin-left:auto;color:#15803d;font-size:14px">Selesai</b>` : ''}</div>${htmlChat(o)}</div>`;
            }).join('') : (done.length || BARU_SELESAI ? '' : kosongPesan('Belum ada pesanan.'));
            const nb = Object.values(BELUM).reduce((a, b) => a + (b || 0), 0);
            const tampilDone = ak.length ? [] : done.slice(0, 1); // hanya satu pesanan selesai (terbaru), sisanya ada di Riwayat
            if (!tampilDone.length) h = `<div class="ak-bar"><small class="ak-live">${ak.length && LIVE ? '● Progres diperbarui otomatis' : ''}</small><button type="button" class="ak-rw" id="ak-rw" data-aksi="rw">Chat${nb ? `<span class="ak-bdg">${nb}</span>` : ''}</button></div>` + h;
            // Selama masih ada pesanan aktif, bagian selesai disembunyikan; begitu aktif selesai, kartu selesai menggantikan posisinya
            if (tampilDone.length) h += tampilDone.map(o => {
                const ada = jumlahHasil(o), revisi = jumlahRevisi(o);
                return `<div class="ak-tr ak-sls"><div><span class="ak-id">#${noOrd(o)}</span><br><b>${eh(o.judul)}</b><br><small>${eh(o.layanan)}</small></div>
<div class="ak-aksi">${o.rating ? `<small>Penilaian Anda: <b>${'★'.repeat(o.rating)}${'☆'.repeat(5 - o.rating)}</b></small>` : `<button type="button" class="ak-btn" data-aksi="rating" data-id="${o.id}">★ Beri Bintang &amp; Ceritakan Pengalaman</button>`}<div class="ak-baris"><button type="button" class="ak-btn alt" data-aksi="revisi" data-id="${o.id}">✎ Ajukan Revisi</button><button type="button" class="ak-btn alt" data-aksi="komplain" data-id="${o.id}">Komplain</button></div></div>

${CHAT.id === o.id ? `<div class="ak-garis"><b style="color:#15803d;font-size:14px">Selesai</b></div>` : ''}${htmlChat(o)}</div>`;
            }).join('');
            return h;
        }
        function htmlRiwayat() {
            const L = AKUN.pesanan, lunas = L.filter(o => o.harga && o.status_bayar === 'lunas').reduce((a, o) => a + o.harga, 0), tunggu = L.filter(o => o.harga && o.status_bayar !== 'lunas').reduce((a, o) => a + o.harga, 0);
            if (!L.length) return kosongPesan('Belum ada transaksi. Invoice akan muncul setelah Anda memesan jasa.');
            return `<div class="ak-sum"><div><small>Total Pesanan</small><b>${L.length}</b></div><div><small>Sudah Dibayar</small><b>${rp(lunas)}</b></div><div><small>Menunggu Pembayaran</small><b>${rp(tunggu)}</b></div></div>` + L.map(o => {
                const lun = o.status_bayar === 'lunas';
                return `<div class="ak-tr"><div><span class="ak-id">${o.harga ? noInv(o) : '#' + noOrd(o)}</span> <small>• ${tglID(o.dibuat)}</small><br><b>${eh(o.judul)}</b><br><small>${eh(o.layanan)}</small>${tuntas(o) ? '<br><span class="ak-chip c-ok">✓ Selesai</span>' : ''}</div>
<div style="text-align:right">${o.harga ? `<b>${rp(o.harga)}</b><br><span class="ak-chip ${lun ? 'c-ok' : 'c-wait'}">${lun ? 'Lunas' : 'Belum Dibayar'}</span><div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:8px">${!lun && o.status !== 'batal' ? `<button type="button" class="ak-btn" data-aksi="bayar" data-id="${o.id}">Bayar Sekarang</button>` : ''}<button type="button" class="ak-btn alt" data-aksi="invoice" data-id="${o.id}">Lihat Invoice</button></div>` : `<span class="ak-chip c-wait">Menunggu penetapan harga</span><br><small>Estimasi ${eh(o.estimasi || '—')}</small>`}</div>${tuntas(o) && jumlahHasil(o) ? '<div style="flex-basis:100%">' + htmlHasilAwal(o) + '</div>' : ''}</div>`;
            }).join('');
        }
        function htmlPengaturan() {
            const u = AKUN.user, pr = AKUN.prof, md = u.user_metadata || {};
            const prov = (u.app_metadata && u.app_metadata.providers) || [];
            const google = prov.includes('google'), email = prov.includes('email');
            const metode = [google ? 'Google' : '', email ? 'Email & Kata Sandi' : ''].filter(Boolean).join(' + ') || 'Email';
            const v = x => x ? eh(x) : '—';
            return `<div class="ak-o"><h3>Info Akun</h3><div class="ak-ia"><div><small>Email</small><b>${eh(emailTampil(u.email) || '—')}</b></div><div><small>Metode Masuk</small><b>${metode}</b></div><div><small>Terdaftar Sejak</small><b>${tglID(u.created_at)}</b></div></div></div>
<div class="ak-o"><h3>Ganti Kata Sandi</h3>${google && !email ? '<small>Akun Anda masuk dengan Google. Mengatur kata sandi di sini membuat Anda juga bisa masuk lewat email.</small>' : ''}
<div class="ak-f"><div><label for="st-pw1">Kata sandi baru</label><input id="st-pw1" type="password" autocomplete="new-password" placeholder="Minimal 8 karakter"></div><div><label for="st-pw2">Ulangi kata sandi baru</label><input id="st-pw2" type="password" autocomplete="new-password"></div></div>
<div><button type="button" class="ak-btn" data-aksi="ganti-sandi">Simpan Kata Sandi</button> <span class="ak-msg" id="st-msg"></span></div></div>
<div class="ak-o"><h3>Privasi</h3><label style="display:flex;gap:10px;align-items:flex-start;font-weight:600;cursor:pointer"><input type="checkbox" id="st-wa" style="width:auto;margin-top:3px"${md.sembunyi_wa ? ' checked' : ''}><span>Sembunyikan nomor WhatsApp di kartu pelajar<br><small>Nomor tetap tersimpan, hanya tidak ditampilkan di kartu.</small></span></label>
<div><button type="button" class="ak-btn alt" data-aksi="keluar-semua">Keluar dari Semua Perangkat</button> <span class="ak-msg" id="st-msg2"></span></div></div>
<div class="ak-o"><h3>Preferensi Kampus</h3><div class="ak-g"><div><small>Jenjang</small><b>${v(pr.jenjang)}</b></div><div><small>Sekolah / Kampus</small><b>${v(pr.kampus)}</b></div><div><small>Jurusan</small><b>${v(pr.jurusan)}</b></div></div><div><button type="button" class="ak-btn alt" data-aksi="ke-profil">Ubah di Profil</button></div></div>`;
        }
        async function gantiSandiAkun() {
            const m = (t, ok) => { const e = document.getElementById('st-msg'); if (e) { e.textContent = t; e.style.color = ok ? '#0f766e' : '#dc2626'; } };
            const a = document.getElementById('st-pw1').value, b = document.getElementById('st-pw2').value;
            if (a.length < 8) return m('Kata sandi minimal 8 karakter.', false);
            if (a !== b) return m('Konfirmasi kata sandi tidak sama.', false);
            const { error } = await db.auth.updateUser({ password: a });
            if (error) return m('Gagal: ' + error.message, false);
            document.getElementById('st-pw1').value = ''; document.getElementById('st-pw2').value = '';
            m('Kata sandi berhasil diganti.', true);
        }
        async function simpanPrivasi(on) {
            const { data, error } = await db.auth.updateUser({ data: { sembunyi_wa: on } });
            const e = document.getElementById('st-msg2');
            if (error) { if (e) { e.textContent = 'Gagal menyimpan: ' + error.message; e.style.color = '#dc2626'; } return; }
            if (data && data.user) AKUN.user = data.user;
            if (e) { e.textContent = 'Pengaturan tersimpan.'; e.style.color = '#0f766e'; }
        }
        async function keluarSemua() {
            if (!confirm('Keluar dari semua perangkat, termasuk perangkat ini?')) return;
            await setOffline(); await db.auth.signOut({ scope: 'global' });
            tutupAkun(); homeRoot.getElementById('nuOut').click();
        }
        // Formulir revisi & komplain ditampilkan di dalam popup yang sama (bukan popup baru)
        let FORM = null;
        function bukaForm(judul, isi) {
            const b = document.getElementById('ak-b'), inp = document.getElementById('ak-cin');
            if (inp) CHAT.draft = inp.value;
            const bx = document.createElement('div'); bx.className = 'ak-form'; bx.innerHTML = isi;
            document.getElementById('ak-t').textContent = judul;
            const rb = document.getElementById('ak-rw'); if (rb) rb.hidden = true; sinkronKembali();
            b.innerHTML = ''; b.appendChild(bx); FORM = bx; modalAkun.scrollTop = 0;
            bx.addEventListener('click', e => { if (e.target.closest('[data-x]')) tutupForm(); });
            return bx;
        }
        function tutupForm() {
            FORM = null;
            document.getElementById('ak-t').textContent = AKUN.view === 'riwayat' ? 'Riwayat Transaksi & Invoice' : 'Pesanan Aktif';
            tampilAkun();
        }
        function infoForm(judul, teks) {
            bukaForm(judul, `<p class="ak-msg">${eh(teks)}</p><div class="ak-kanan"><button type="button" data-x class="ak-btn">Kembali</button></div>`);
        }
        function ajukanKomplain(id) {
            const o = AKUN.pesanan.find(x => x.id === id); if (!o) return;
            const bx = bukaForm('Komplain', `<small>#${noOrd(o)} • ${eh(o.judul)}</small>
<label for="km-isi">Jelaskan masalah pada pesanan ini</label>
<textarea id="km-isi" maxlength="1500" rows="6" placeholder="Contoh: Hasil yang dikirim belum sesuai dengan catatan pesanan…"></textarea>
<small id="km-err" class="ak-err" hidden></small>
<div class="ak-kanan"><button type="button" data-x class="ak-btn">Batal</button><button type="button" id="km-ok" class="ak-btn">Kirim Komplain</button></div>`);
            const er = bx.querySelector('#km-err'), ta = bx.querySelector('#km-isi'), ok = bx.querySelector('#km-ok');
            const gagal = t => { ok.disabled = false; ok.textContent = 'Kirim Komplain'; er.textContent = t; er.hidden = false; };
            ta.focus();
            ok.addEventListener('click', async () => {
                const d = ta.value.trim(); if (!d) return gagal('Tulis dulu masalahnya.');
                ok.disabled = true; ok.textContent = 'Mengirim…'; er.hidden = true;
                const { error } = await db.from('tiket').insert({ pesanan_id: id, kategori: 'Komplain Klien', judul: 'Komplain pesanan #' + noOrd(o), deskripsi: d, prioritas: 'sedang' });
                if (error) return gagal('Gagal mengirim komplain: ' + error.message);
                if (FORM === bx) infoForm('Komplain', 'Komplain Anda sudah terkirim. Tim EduService akan menanggapi maksimal 24 jam.');
            });
        }
        async function ajukanRevisi(id) {
            const o = AKUN.pesanan.find(x => x.id === id); if (!o) return;
            // Ambil catatan & hitungan revisi terbaru (kolom jumlah_revisi/maks_revisi opsional)
            let r = await db.from('pesanan').select('catatan,jumlah_revisi,maks_revisi,spesialis_id').eq('id', id).maybeSingle();
            if (r.error) r = await db.from('pesanan').select('catatan,spesialis_id').eq('id', id).maybeSingle();
            const cur = r.data; if (!cur) return infoForm('Ajukan Revisi', 'Data pesanan belum bisa dimuat. Coba lagi sebentar.');
            if (!cur.spesialis_id) return infoForm('Ajukan Revisi', 'Pesanan ini belum diambil tutor, jadi belum bisa direvisi. Hubungi tim lewat Chat atau WhatsApp.');
            const lama = String(cur.catatan || ''), maks = Number(cur.maks_revisi) || 3;
            const ke = Math.max(Number(cur.jumlah_revisi || 0), (lama.match(/\[Revisi ke-\d+\]/g) || []).length);
            if (ke >= maks) return infoForm('Ajukan Revisi', 'Jatah revisi gratis (' + maks + 'x) untuk pesanan ini sudah terpakai. Hubungi tim lewat Chat atau WhatsApp untuk revisi tambahan.');
            const bx = bukaForm('Ajukan Revisi', `<small>#${noOrd(o)} • ${eh(o.judul)} • Revisi ke-${ke + 1} dari ${maks}</small>
<label for="rv-isi">Jelaskan bagian yang ingin direvisi</label>
<textarea id="rv-isi" maxlength="1500" rows="6" placeholder="Contoh: Bab 2 tolong tambahkan 3 referensi jurnal terbaru, dan slide 5 diganti grafik sesuai catatan dosen…"></textarea>
<label for="rv-file">Dokumen untuk direvisi (opsional)</label>
<input type="file" id="rv-file" accept=".pdf,.doc,.docx,.ppt,.pptx,.zip">
<small>PDF, Word, PowerPoint, atau ZIP, maks. 25 MB. Contoh: dokumen yang sudah dicoret dosen. Permintaan dan dokumen ini langsung masuk ke tutor yang mengerjakan pesanan Anda.</small>
<small id="rv-err" class="ak-err" hidden></small>
<div class="ak-kanan"><button type="button" data-x class="ak-btn">Batal</button><button type="button" id="rv-ok" class="ak-btn">Kirim Revisi</button></div>`);
            const er = bx.querySelector('#rv-err'), ta = bx.querySelector('#rv-isi'), ok = bx.querySelector('#rv-ok');
            const selesaiKirim = async t => { await segarkanLive(); if (FORM === bx) infoForm('Ajukan Revisi', t); };
            ta.focus();
            ok.addEventListener('click', async () => {
                const teks = ta.value.trim();
                if (teks.length < 10) { er.textContent = 'Jelaskan revisinya minimal 10 karakter.'; er.hidden = false; return; }
                const f = bx.querySelector('#rv-file').files[0];
                if (f && f.size > 25 * 1024 * 1024) { er.textContent = 'Ukuran dokumen maksimal 25 MB.'; er.hidden = false; return; }
                ok.disabled = true; ok.textContent = 'Mengirim…'; er.hidden = true;
                let path = null;
                if (f) {
                    path = AKUN.user.id + '/' + Date.now() + '-' + f.name.replace(/[^\w.\-]+/g, '_');
                    const up = await db.storage.from('berkas').upload(path, f);
                    if (up.error) { ok.disabled = false; ok.textContent = 'Kirim Revisi'; er.textContent = 'Gagal mengunggah dokumen: ' + up.error.message; er.hidden = false; return; }
                }
                const lamp = f ? ' (dokumen terlampir: ' + f.name + ')' : '';
                const upd = { status: 'revisi', catatan: '[Revisi ke-' + (ke + 1) + '] ' + teks + lamp + (lama ? '\n\n' + lama : '') };
                if (path) upd.file_url = path;
                if (cur.jumlah_revisi !== undefined) upd.jumlah_revisi = ke + 1;
                const u = await db.from('pesanan').update(upd).eq('id', id).select('id');
                if (u.error || !(u.data && u.data.length)) {
                    // Cadangan: kirim sebagai tiket agar tim tetap menerima dan meneruskan ke tutor
                    const t = await db.from('tiket').insert({ pesanan_id: id, kategori: 'Permintaan Revisi', judul: 'Permintaan revisi pesanan #' + noOrd(o), deskripsi: teks + (path ? '\nBerkas revisi (bucket berkas): ' + path : ''), prioritas: 'sedang' });
                    if (t.error) { ok.disabled = false; ok.textContent = 'Kirim Revisi'; er.textContent = 'Gagal mengirim revisi: ' + t.error.message; er.hidden = false; return; }
                    return selesaiKirim('Permintaan revisi terkirim ke tim EduService dan akan diteruskan ke tutor Anda.');
                }
                try { await db.from('pesan').insert({ pesanan_id: id, pengirim_id: AKUN.user.id, isi: '📝 Permintaan revisi ke-' + (ke + 1) + ': ' + teks + lamp }); } catch (e) { console.warn(e); }
                await segarkanLive(); if (FORM === bx) tutupForm();
            });
        }
        function beriRating(id) {
            const o = AKUN.pesanan.find(x => x.id === id); if (!o) return;
            let nilai = 0;
            const bx = document.createElement('div');
            bx.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px;font-family:\'Plus Jakarta Sans\',system-ui,sans-serif';
            bx.innerHTML = `<div role="dialog" aria-modal="true" style="background:#fff;color:#111827;border-radius:16px;max-width:440px;width:100%;padding:20px;display:grid;gap:12px;max-height:90vh;overflow:auto">
<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px"><div><b style="font-size:17px">Nilai Pesanan Anda</b><br><small style="color:#6b7280">${eh(o.judul)} • ${eh(o.layanan)}</small></div><button type="button" data-x style="border:0;background:#f3f4f6;border-radius:8px;width:30px;height:30px;font-size:18px;cursor:pointer" aria-label="Tutup">&times;</button></div>
<div id="rt-st" style="display:flex;gap:6px;font-size:34px;line-height:1;cursor:pointer;color:#d1d5db;user-select:none">${[1, 2, 3, 4, 5].map(n => `<span data-n="${n}" role="button" aria-label="${n} bintang">★</span>`).join('')}</div>
<label style="font-weight:600;font-size:13px">Ceritakan pengalaman Anda</label>
<textarea id="rt-isi" maxlength="500" rows="4" placeholder="Contoh: Makalah selesai tepat waktu, formatnya rapi dan sesuai pedoman…" style="width:100%;border:1px solid #d1d5db;border-radius:10px;padding:10px;font:inherit;font-size:14px;resize:vertical"></textarea>
<small style="color:#6b7280">Cerita ditinjau tim EduService dan, bila disetujui, tampil di halaman depan dengan nama disamarkan (mis. “Annisa Z.”).</small>
<small id="rt-err" style="color:#dc2626;display:none"></small>
<div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" data-x class="ak-btn alt">Batal</button><button type="button" id="rt-ok" class="ak-btn">Kirim</button></div></div>`;
            document.body.appendChild(bx);
            const tutup = () => bx.remove(), er = bx.querySelector('#rt-err'), st = bx.querySelector('#rt-st');
            const warna = () => st.querySelectorAll('span').forEach(x => x.style.color = Number(x.dataset.n) <= nilai ? '#f5a623' : '#d1d5db');
            st.addEventListener('click', e => { const t = e.target.closest('[data-n]'); if (t) { nilai = Number(t.dataset.n); warna(); er.style.display = 'none'; } });
            bx.addEventListener('click', e => { if (e.target === bx || e.target.closest('[data-x]')) tutup(); });
            bx.querySelector('#rt-ok').addEventListener('click', async e => {
                if (!nilai) { er.textContent = 'Pilih jumlah bintang dulu.'; er.style.display = 'block'; return; }
                e.target.disabled = true; e.target.textContent = 'Mengirim…';
                const { error } = await db.rpc('kirim_testimoni', { p_id: id, p_rating: nilai, p_isi: bx.querySelector('#rt-isi').value.trim() || null });
                if (error) { er.textContent = 'Gagal menyimpan: ' + error.message; er.style.display = 'block'; e.target.disabled = false; e.target.textContent = 'Kirim'; return; }
                tutup(); await muatAkun(AKUN.user); tampilAkun(); muatPublik();
                alert('Terima kasih! Penilaian dan cerita Anda sudah terkirim.');
            });
        }
        // ===== Foto profil =====
        async function muatFoto(user) {
            const path = (user.user_metadata || {}).foto_path;
            if (!path) { FOTO = null; terapkanFoto(); return; }
            if (FOTO && FOTO.path === path && FOTO.exp > Date.now()) { terapkanFoto(); return; }
            try {
                const { data, error } = await db.storage.from('berkas').createSignedUrl(path, 86400);
                FOTO = (!error && data) ? { path: path, url: data.signedUrl, exp: Date.now() + 82800000 } : null;
            } catch (e) { FOTO = null; }
            terapkanFoto();
        }
        function kecilkanFoto(f) {
            return new Promise((ok, gagal) => {
                const url = URL.createObjectURL(f), im = new Image();
                im.onload = () => {
                    const S = 320, c = document.createElement('canvas'); c.width = c.height = S;
                    const m = Math.min(im.width, im.height);
                    c.getContext('2d').drawImage(im, (im.width - m) / 2, (im.height - m) / 2, m, m, 0, 0, S, S);
                    URL.revokeObjectURL(url);
                    c.toBlob(b => b ? ok(b) : gagal(new Error('Gagal memproses gambar')), 'image/jpeg', 0.88);
                };
                im.onerror = () => { URL.revokeObjectURL(url); gagal(new Error('Format gambar tidak didukung. Pakai JPG atau PNG.')); };
                im.src = url;
            });
        }
        const pesanFoto = t => { const m = document.getElementById('pf-fmsg'); if (m) m.textContent = t; };
        async function unggahFoto(f) {
            if (!f || !AKUN) return;
            if (!/^image\//.test(f.type)) return pesanFoto('File harus berupa gambar.');
            if (f.size > 10 * 1024 * 1024) return pesanFoto('Ukuran foto maksimal 10 MB.');
            pesanFoto('Mengunggah foto…');
            try {
                const blob = await kecilkanFoto(f);
                const path = AKUN.user.id + '/foto-' + Date.now() + '.jpg';
                const up = await db.storage.from('berkas').upload(path, blob, { contentType: 'image/jpeg' });
                if (up.error) throw up.error;
                const lama = (AKUN.user.user_metadata || {}).foto_path;
                const { data, error } = await db.auth.updateUser({ data: { foto_path: path } });
                if (error) { await db.storage.from('berkas').remove([path]); throw error; }
                if (data && data.user) AKUN.user = data.user;
                if (lama) db.storage.from('berkas').remove([lama]).catch(() => { });
                const sy = await db.rpc('simpan_foto', { p_path: path });
                FOTO = null; await muatFoto(AKUN.user);
                if (sy && sy.error) { tampilAkun(); return pesanFoto('Foto tersimpan, tetapi belum terbaca admin: ' + sy.error.message); }
                tampilAkun(); pesanFoto('Foto profil diperbarui.');
            } catch (e) { pesanFoto('Gagal mengunggah foto: ' + (e.message || e)); }
        }
        async function hapusFoto() {
            if (!AKUN || !confirm('Hapus foto profil?')) return;
            const lama = (AKUN.user.user_metadata || {}).foto_path;
            const { data, error } = await db.auth.updateUser({ data: { foto_path: null } });
            if (error) return pesanFoto('Gagal menghapus foto: ' + error.message);
            if (data && data.user) AKUN.user = data.user;
            if (lama) db.storage.from('berkas').remove([lama]).catch(() => { });
            FOTO = null; terapkanFoto(); tampilAkun(); pesanFoto('Foto dihapus.');
        }

        // ===== Realtime: progres pesanan + chat dengan tim =====
        let LIVE = false, LIVE_CH = null, LIVE_T = null;
        let CHAT = { id: null, msgs: [], draft: '', memuat: false, err: '' };
        const BELUM = {}; // id pesanan -> jumlah pesan tim yang belum dibaca
        function isiChat() {
            if (CHAT.memuat) return '<small>Memuat percakapan…</small>';
            if (CHAT.err) return '<small style="color:#dc2626">Chat belum bisa dimuat: ' + eh(CHAT.err) + '</small>';
            const o = AKUN.pesanan.find(x => x.id === CHAT.id) || {};
            let sisa = ((AKUN.hasil || {})[CHAT.id] || []).slice(); // urut dari yang terbaru
            // Berkas yang sudah punya tombol di pesan (format [[berkas:...]]) tidak ditampilkan dua kali
            const diPesan = new Set();
            CHAT.msgs.forEach(m => { for (const x of String(m.isi || '').matchAll(RE_BERKAS)) diPesan.add(x[2]); });
            sisa = sisa.filter(r => !diPesan.has(r.path));
            // Pasangkan baris "Berkas: nama" pada balasan karyawan dengan berkasnya, mulai dari pesan terbaru
            const lampiran = {};
            CHAT.msgs.slice().reverse().forEach(m => {
                if (m.pengirim_id === AKUN.user.id) return;
                const baris = /^Berkas: (.+)$/m.exec(String(m.isi || '')); if (!baris) return;
                const teks = baris[1].trim(), nama = teks.split(/\s*,\s*/);
                sisa.slice().forEach(r => {
                    const k = nama.indexOf(r.nama_file);
                    if (k < 0 && (teks !== r.nama_file || lampiran[m.id])) return;
                    (lampiran[m.id] = lampiran[m.id] || []).push(r);
                    sisa.splice(sisa.indexOf(r), 1);
                    if (k >= 0) nama.splice(k, 1); else nama.length = 0;
                });
            });
            // Berkas yang tidak disebut di pesan mana pun tetap bisa diunduh
            let lain = sisa.slice().reverse().map(r => tombolBerkas(r.path, r.nama_file)).join('');
            const semua = (AKUN.hasil || {})[CHAT.id] || [];
            if (o.hasil_url && !diPesan.has(o.hasil_url) && !semua.some(r => r.path === o.hasil_url)) lain += tombolBerkas(o.hasil_url, 'Unduh Hasil', 'unduh');
            const awal = lain ? `<div class="ak-m tim"><b>Karyawan</b><span>📎 Berkas hasil pesanan</span><div>${lain}</div></div>` : '';
            if (!CHAT.msgs.length) return awal || '<small>Belum ada pesan. Tulis pertanyaan atau catatan Anda untuk tim.</small>';
            let ke = 0; const nomor = {};
            CHAT.msgs.forEach(m => { if (m.pengirim_id !== AKUN.user.id && /Revisi selesai dikerjakan|Hasil revisi sudah dikirim/.test(m.isi || '')) nomor[m.id] = ++ke; });
            return awal + CHAT.msgs.map(m => { const me = m.pengirim_id === AKUN.user.id; const f = (lampiran[m.id] || []).map(r => tombolBerkas(r.path, r.nama_file)).join(''); return `<div class="ak-m ${me ? 'me' : 'tim'}"><b>${me ? 'Anda' : 'Karyawan'}</b><span>${isiPesanHTML(m.isi).replace(/Revisi selesai dikerjakan|Hasil revisi sudah dikirim/, x => !nomor[m.id] ? x : x[0] === 'R' ? 'Revisi ke-' + nomor[m.id] + ' selesai dikerjakan' : 'Hasil revisi ke-' + nomor[m.id] + ' sudah dikirim').replace('Silakan cek tombol Unduh Hasil pada pesanan Anda.', f ? 'Silakan unduh berkasnya di bawah ini.' : '$&')}</span>${f ? `<div>${f}</div>` : ''}<small>${tglID(m.dibuat, true)}</small></div>`; }).join('');
        }
        // Pesan tutor membawa berkas dengan format [[berkas:path|nama]] -> tombol unduh (bucket hasil-kerja)
        const RE_BERKAS = /\[\[(berkas|klien):([^|\]]+)\|([^\]]*)\]\]/g; // berkas = bucket hasil-kerja (tim), klien = bucket berkas (klien)
        const ADA_GAMBAR = n => /\.(jpe?g|png|gif|webp|bmp|heic|heif)$/i.test(String(n || ''));
        function isiPesanHTML(t) {
            t = String(t == null ? '' : t); let h = '', i = 0, m; RE_BERKAS.lastIndex = 0;
            while ((m = RE_BERKAS.exec(t))) {
                const aksi = m[1] === 'klien' ? 'unduh' : 'unduhhk', nm = m[3] || 'Berkas';
                h += eh(t.slice(i, m.index)) + (ADA_GAMBAR(nm) ? `<img class="ak-img" alt="${eh(nm)}" data-aksi="${aksi}" data-path="${eh(m[2])}" data-bk="${m[1] === 'klien' ? 'berkas' : 'hasil-kerja'}">` : `<button type="button" class="ak-btn ak-fb" data-aksi="${aksi}" data-path="${eh(m[2])}">⬇ ${eh(nm)}</button>`); i = m.index + m[0].length;
            }
            return h + eh(t.slice(i));
        }
        const teksPolos = t => String(t == null ? '' : t).replace(RE_BERKAS, '📎 $3');
        // Berkas hasil dari tutor (tabel hasil_kerja + hasil_url lama) ditampilkan di dalam chat
        function jumlahHasil(o) {
            const hk = (AKUN.hasil || {})[o.id] || [];
            return hk.length + (o.hasil_url && !hk.some(r => r.path === o.hasil_url) ? 1 : 0);
        }
        function labelChat(o) { return 'Chat Karyawan' + (BELUM[o.id] ? ' (' + BELUM[o.id] + ')' : ''); }
        const jumlahRevisi = o => (String(o.catatan || '').match(/\[Revisi ke-\d+\]/g) || []).length;
        // Pesanan tuntas: klien menekan Selesai, atau hasil revisi ke-3 sudah dikirim
        const MAKS_REVISI = 3;
        const diterima = o => /\[Diterima klien\]/.test(String(o.catatan || ''));
        const tuntas = o => o.status === 'selesai' && (diterima(o) || jumlahRevisi(o) >= MAKS_REVISI);
        async function nyatakanSelesai(id) {
            const o = AKUN.pesanan.find(x => x.id === id); if (!o) return;
            const r = await db.from('pesanan').select('catatan').eq('id', id).maybeSingle();
            if (r.error || !r.data) return alert('Data pesanan belum bisa dimuat. Coba lagi sebentar.');
            const u = await db.from('pesanan').update({ status: 'selesai', catatan: '[Diterima klien] ' + String(r.data.catatan || '') }).eq('id', id).select('id');
            if (u.error || !(u.data && u.data.length)) return alert('Gagal menyelesaikan pesanan: ' + (u.error ? u.error.message : 'akun klien belum diizinkan mengubah pesanan ini (aturan RLS Supabase).'));
            if (CHAT.id === id) CHAT = { id: null, msgs: [], draft: '', memuat: false, err: '' };
            BARU_SELESAI = true;
            await segarkanLive();
        }
        let BARU_SELESAI = false; // setelah Selesai ditekan, area pesanan dibiarkan putih kosong
        const tombolBerkas = (path, nama, aksi) => `<button type="button" class="ak-btn ak-fb" data-aksi="${aksi || 'unduhhk'}" data-path="${eh(path)}">⬇ ${eh(nama || 'Unduh hasil')}</button>`;
        // Kotak unduhan: dipakai saat chat masih terkunci dan di Riwayat untuk pesanan tuntas
        function htmlHasilAwal(o) {
            const hk = (AKUN.hasil || {})[o.id] || [];
            let t = hk.map(r => tombolBerkas(r.path, r.nama_file)).join('');
            if (o.hasil_url && !hk.some(r => r.path === o.hasil_url)) t += tombolBerkas(o.hasil_url, 'Unduh Hasil', 'unduh');
            return `<div class="ak-hasil"><small>Berkas Hasil</small><div>${t}</div></div>`;
        }
        function htmlChat(o, baca) {
            if (CHAT.id !== o.id) return '';
            return `<div class="ak-chat"><div class="ak-cl" id="ak-cl">${isiChat()}</div>${baca ? '' : `<div class="ak-ci"><button type="button" class="ak-btn alt ak-clip" data-aksi="lampir" title="Kirim foto / gambar / PDF" aria-label="Lampirkan berkas">📎</button><input type="file" id="ak-cf" accept="image/*,application/pdf" hidden><input id="ak-cin" type="text" maxlength="1000" placeholder="Tulis pesan untuk karyawan…" autocomplete="off"><button type="button" class="ak-btn" data-aksi="kirim-chat">Kirim</button></div><small id="ak-cmsg">Percakapan ini hanya dapat dilihat oleh Anda dan tim EduService. Bisa kirim foto, gambar, atau PDF (maks. 25 MB).</small>`}</div>`;
        }

        // ===== Riwayat chat karyawan (lihat chat lama & data yang pernah dikirim) =====
        const CHAT_KOSONG = () => ({ id: null, msgs: [], draft: '', memuat: false, err: '' });
        function htmlRiwayatChat() {
            if (RW.id) {
                const o = AKUN.pesanan.find(x => x.id === RW.id);
                if (!o) return '<div class="ak-empty">Pesanan tidak ditemukan.</div>';
                return `<div class="ak-o"><div><span class="ak-id">#${noOrd(o)}</span> <small>• ${eh(o.judul)}</small></div>${htmlChat(o, tuntas(o))}${tuntas(o) ? '<small>Pesanan ini sudah selesai, chat hanya bisa dibaca.</small>' : ''}</div>`;
            }
            const ada = (AKUN.chatIds || new Set());
            const L = AKUN.pesanan.filter(o => o.spesialis_id); // chat langsung ke karyawan yang mengklaim tugas; belum diklaim = belum ada chat
            return (L.length
                ? L.map(o => `<button type="button" class="ak-rwi" data-aksi="rw-buka" data-id="${o.id}">#${noOrd(o)} • ${eh(o.judul)}${BELUM[o.id] ? `<span class="ak-bdg">${BELUM[o.id]}</span>` : ''}${tuntas(o) ? '<br><small>Selesai</small>' : ''}</button>`).join('')
                : '<div class="ak-empty"><span>Belum ada tugas yang diambil karyawan. Chat terbuka otomatis setelah ada karyawan yang mengambil tugas Anda.</span></div>');
        }
        async function bukaRwChat(id) {
            const o0 = AKUN.pesanan.find(x => x.id === id); if (o0 && !o0.spesialis_id) return alert('Tugas ini belum diambil karyawan.');
            RW = { id: id }; CHAT = { id: id, msgs: [], draft: '', memuat: true, err: '' }; BELUM[id] = 0; tampilAkun();
            const { data, error } = await db.from('pesan').select('id,pesanan_id,pengirim_id,isi,dibuat').eq('pesanan_id', id).order('dibuat', { ascending: true }).limit(300);
            if (CHAT.id !== id) return;
            CHAT.memuat = false; if (error) CHAT.err = error.message; else CHAT.msgs = data || [];
            paintChat();
        }
        function paintChat() { const l = document.getElementById('ak-cl'); if (l) { l.innerHTML = isiChat(); l.scrollTop = l.scrollHeight; muatGambar(l); } }
        const GB_CACHE = {};
        async function muatGambar(l) {
            for (const im of l.querySelectorAll('img.ak-img[data-path]:not([src])')) {
                const k = im.dataset.bk + '/' + im.dataset.path;
                try {
                    if (!GB_CACHE[k] || GB_CACHE[k].exp < Date.now()) { const r = await db.storage.from(im.dataset.bk).createSignedUrl(im.dataset.path, 3600); if (r.error) throw r.error; GB_CACHE[k] = { url: r.data.signedUrl, exp: Date.now() + 3000000 }; }
                    im.addEventListener('load', () => { l.scrollTop = l.scrollHeight; }, { once: true }); im.src = GB_CACHE[k].url;
                } catch (e) { im.replaceWith(Object.assign(document.createElement('small'), { textContent: '🖼 ' + (im.alt || 'gambar') + ' (gagal dimuat)' })); }
            }
        }
        async function kirimLampiran(f) {
            if (!f || !CHAT.id) return;
            const msg = (t, err) => { const e = document.getElementById('ak-cmsg'); if (e) { e.textContent = t; e.style.color = err ? '#dc2626' : ''; } };
            const okTipe = /^image\//.test(f.type) || f.type === 'application/pdf' || ADA_GAMBAR(f.name) || /\.pdf$/i.test(f.name);
            if (!okTipe) return msg('Hanya foto/gambar atau PDF yang bisa dikirim.', true);
            if (f.size > 25 * 1024 * 1024) return msg('Ukuran berkas maksimal 25 MB.', true);
            msg('Mengunggah ' + f.name + '…');
            const id = CHAT.id, path = AKUN.user.id + '/chat-' + Date.now() + '-' + f.name.replace(/[^\w.\-]+/g, '_');
            const up = await db.storage.from('berkas').upload(path, f);
            if (up.error) return msg('Gagal mengunggah: ' + up.error.message, true);
            const { data, error } = await db.from('pesan').insert({ pesanan_id: id, pengirim_id: AKUN.user.id, isi: '[[klien:' + path + '|' + f.name.replace(/[\]|]/g, '_') + ']]' }).select('id,pesanan_id,pengirim_id,isi,dibuat').single();
            if (error) { db.storage.from('berkas').remove([path]).catch(() => { }); return msg('Pesan gagal terkirim: ' + error.message, true); }
            if (AKUN.chatIds) AKUN.chatIds.add(id);
            if (CHAT.id === id) tambahPesan(data);
            msg('Terkirim.');
        }
        function tambahPesan(m) { if (!CHAT.msgs.some(x => x.id === m.id)) CHAT.msgs.push(m); paintChat(); }
        async function bukaChatOtomatis(id) {
            CHAT = { id: id, msgs: [], draft: '', memuat: true, err: '' }; BELUM[id] = 0; tampilAkun();
            const { data, error } = await db.from('pesan').select('id,pesanan_id,pengirim_id,isi,dibuat').eq('pesanan_id', id).order('dibuat', { ascending: true }).limit(300);
            if (CHAT.id !== id) return;
            CHAT.memuat = false; if (error) CHAT.err = error.message; else CHAT.msgs = data || [];
            paintChat();
        }
        async function bukaChat(id) {
            const o = AKUN.pesanan.find(x => x.id === id);
                        if (CHAT.id === id) { CHAT = { id: null, msgs: [], draft: '', memuat: false, err: '' }; return tampilAkun(); }
            CHAT = { id: id, msgs: [], draft: '', memuat: true, err: '' }; BELUM[id] = 0; tampilAkun();
            const { data, error } = await db.from('pesan').select('id,pesanan_id,pengirim_id,isi,dibuat').eq('pesanan_id', id).order('dibuat', { ascending: true }).limit(300);
            if (CHAT.id !== id) return;
            CHAT.memuat = false; if (error) CHAT.err = error.message; else CHAT.msgs = data || [];
            paintChat();
        }
        async function kirimChat() {
            const inp = document.getElementById('ak-cin'); if (!inp || !CHAT.id) return;
            const t = inp.value.trim(); if (!t) return;
            const op = AKUN.pesanan.find(x => x.id === CHAT.id); if (op && !op.spesialis_id) return alert('Tugas ini belum diambil karyawan, jadi chat belum bisa dikirim.');
            inp.disabled = true;
            const { data, error } = await db.from('pesan').insert({ pesanan_id: CHAT.id, pengirim_id: AKUN.user.id, isi: t }).select('id,pesanan_id,pengirim_id,isi,dibuat').single();
            inp.disabled = false;
            if (error) { alert('Pesan gagal terkirim: ' + error.message); return; }
            inp.value = ''; CHAT.draft = ''; tambahPesan(data); inp.focus();
        }
        function pesanLive(m) {
            if (!m) return;
            if (AKUN && AKUN.chatIds) AKUN.chatIds.add(m.pesanan_id);
            if (CHAT.id === m.pesanan_id) return tambahPesan(m);
            if (AKUN && m.pengirim_id === AKUN.user.id) return;
            BELUM[m.pesanan_id] = (BELUM[m.pesanan_id] || 0) + 1;
            try { if (AKUN && (AKUN.user.user_metadata || {}).notif_tugas !== false && 'Notification' in window && Notification.permission === 'granted') new Notification('Pesan baru dari Karyawan', { body: teksPolos(m.isi).slice(0, 80) }); } catch (e) { }
            if (AKUN && !modalAkun.hidden && AKUN.view === 'aktif') tampilAkun();
        }
        async function segarkanLive() {
            if (!AKUN) return;
            await muatAkun(AKUN.user);
            if (AKUN && !modalAkun.hidden && (AKUN.view === 'aktif' || AKUN.view === 'riwayat')) tampilAkun();
        }
        function mulaiLive(user) {
            if (!db || LIVE_CH || !db.channel) return;
            try {
                LIVE_CH = db.channel('edu-live-' + user.id)
                    .on('postgres_changes', { event: '*', schema: 'public', table: 'pesanan' }, () => { clearTimeout(LIVE_T); LIVE_T = setTimeout(segarkanLive, 400); })
                    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'pesan' }, p => pesanLive(p.new))
                    .subscribe(st => { const was = LIVE; LIVE = st === 'SUBSCRIBED'; if (LIVE !== was && AKUN && !modalAkun.hidden && AKUN.view === 'aktif') tampilAkun(); });
            } catch (e) { LIVE_CH = null; }
        }
        /* Perbaikan pembayaran: status Lunas ikut berubah otomatis setelah bayar di DOKU */
        let PANTAU_T = null, CEK_JALAN = {};
        // Minta server menanyakan langsung ke DOKU apakah invoice sudah dibayar (cadangan bila webhook terlambat/gagal)
        async function cekBayarDoku(id) {
            if (!db || CEK_JALAN[id]) return null;
            CEK_JALAN[id] = true;
            try {
                const { data, error } = await db.functions.invoke('cek-bayar-doku', { body: { pesanan_id: id } });
                if (error) { console.warn('cek-bayar-doku', error.message); return null; }
                return data;
            } catch (e) { console.warn('cek-bayar-doku', e); return null; }
            finally { CEK_JALAN[id] = false; }
        }
        function pantauBayar(id) {
            clearInterval(PANTAU_T);
            let n = 0;
            PANTAU_T = setInterval(async () => {
                if (!AKUN || !db || ++n > 120) { clearInterval(PANTAU_T); return; } // berhenti setelah ±10 menit
                try {
                    if (n % 2 === 0) await cekBayarDoku(id); // tiap ±10 detik tanya DOKU langsung
                    const r = await db.from('pesanan').select('status_bayar').eq('id', id).maybeSingle();
                    if (r.data && r.data.status_bayar === 'lunas') { clearInterval(PANTAU_T); await segarkanLive(); }
                } catch (e) { }
            }, 5000);
        }
        // Saat kembali ke tab ini: cek semua tagihan yang masih belum dibayar
        async function cekSemuaBelumBayar(btn) {
            if (!AKUN || !db) return;
            const L = AKUN.pesanan.filter(o => o.harga && o.status_bayar !== 'lunas' && o.status !== 'batal');
            if (!L.length) return;
            const asli = btn ? btn.textContent : '';
            if (btn) { btn.disabled = true; btn.textContent = 'Memeriksa…'; }
            try { await Promise.all(L.map(o => cekBayarDoku(o.id))); await segarkanLive(); }
            finally { if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = asli; } }
        }
        // Kembali ke tab EduService setelah membayar: periksa ke DOKU lalu muat ulang status pesanan
        window.addEventListener('focus', () => { if (AKUN) cekSemuaBelumBayar(); });
        document.addEventListener('visibilitychange', () => { if (!document.hidden && AKUN) cekSemuaBelumBayar(); });
        function hentikanLive() {
            clearInterval(PANTAU_T);
            try { if (LIVE_CH && db) db.removeChannel(LIVE_CH); } catch (e) { }
            LIVE_CH = null; LIVE = false; clearTimeout(LIVE_T);
            CHAT = { id: null, msgs: [], draft: '', memuat: false, err: '' };
            Object.keys(BELUM).forEach(k => delete BELUM[k]);
        }
        function sinkronKembali() {
            const bk = document.getElementById('ak-bk'), hl = document.getElementById('ak-hl'); if (!bk) return;
            const tampil = !!RW && !(FORM && FORM.isConnected);
            bk.hidden = !tampil; if (hl) hl.classList.toggle('rw', tampil);
        }
        function tampilAkun() {
            const b = document.getElementById('ak-b');
            if (!AKUN) return;
            sinkronKembali();
            if (FORM && FORM.isConnected) return; // jangan timpa formulir yang sedang diisi
            if (AKUN.view === 'aktif' && !AKUN.gagal && !RW && !CHAT.id) {
                // Chat muncul otomatis setelah klien mengirim revisi (tanpa tombol Chat Karyawan)
                const lst = aktifSaja().length ? aktifSaja() : AKUN.pesanan.filter(o => o.status === 'selesai' && !tuntas(o)).slice(0, 1);
                const t = lst.find(o => o.spesialis_id && jumlahRevisi(o) && !tuntas(o));
                if (t) return bukaChatOtomatis(t.id);
            }
            if (AKUN.view === 'aktif') document.getElementById('ak-t').textContent = RW ? 'Chat Karyawan' : (!aktifSaja().length && AKUN.pesanan.some(o => o.status === 'selesai' && !tuntas(o)) ? 'Pesanan Selesai' : 'Pesanan Aktif');
            const inp0 = document.getElementById('ak-cin'), fokus = !!inp0 && document.activeElement === inp0;
            if (inp0) CHAT.draft = inp0.value;
            if (AKUN.gagal) { b.innerHTML = `<div class="ak-empty">Data belum bisa dimuat: ${eh(AKUN.pesan)}<br><small>Pastikan SQL tambahan sudah dijalankan di Supabase.</small></div>`; return; }
            b.innerHTML = { profil: htmlProfil, aktif: htmlAktif, riwayat: htmlRiwayat, pengaturan: htmlPengaturan }[AKUN.view]();
            const inp = document.getElementById('ak-cin');
            if (inp) { inp.value = CHAT.draft || ''; if (fokus) inp.focus(); }
            paintChat();
        }
        async function bukaAkun(k) {
            if (!AKUN) return;
            AKUN.view = k; FORM = null; BARU_SELESAI = false; if (RW) CHAT = CHAT_KOSONG(); RW = null; sinkronKembali();
            document.getElementById('ak-t').textContent = { profil: 'Profil Saya & Kartu Pelajar', aktif: 'Pesanan Aktif', riwayat: 'Riwayat Transaksi & Invoice', pengaturan: 'Pengaturan Akun' }[k];
            document.getElementById('ak-b').innerHTML = '<div class="ak-empty">Memuat data…</div>';
            modalAkun.hidden = false; document.body.style.overflow = 'hidden';
            await muatAkun(AKUN.user); if (AKUN) tampilAkun();
        }
        let SIMPAN_JALAN = false;
        async function simpanProfil(btn) {
            const v = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
            const msg = (t, ok) => { const m = document.getElementById('pf-msg'); if (m) { m.textContent = t; m.style.color = ok ? '#0f766e' : '#dc2626'; } };
            const tombol = (t, mati) => { const b = btn && btn.isConnected ? btn : document.querySelector('#akunModal [data-aksi="simpan"]'); if (b) { b.textContent = t; b.disabled = !!mati; b.style.opacity = mati ? '.7' : ''; } };
            if (SIMPAN_JALAN) return;
            msg('', true);
            const nama = v('pf-nama');
            if (nama.length < 2) return msg('Nama lengkap wajib diisi (minimal 2 karakter).', false);
            if (v('pf-hp').replace(/\D/g, '').length < 9) return msg('Nomor WhatsApp wajib diisi dengan benar.', false);
            if (!v('pf-jenjang')) return msg('Jenjang wajib dipilih.', false);
            if (v('pf-kampus').length < 2) return msg('Sekolah / Kampus wajib diisi.', false);
            if (v('pf-jur').length < 2) return msg('Jurusan wajib diisi.', false);
            const d = { nama: nama, no_hp: v('pf-hp'), kampus: v('pf-kampus'), jurusan: v('pf-jur'), nim: v('pf-nim'), jenjang: v('pf-jenjang') };
            SIMPAN_JALAN = true; tombol('Menyimpan…', true);
            try {
                const { error } = await db.rpc('simpan_profil', { p_nama: d.nama, p_no_hp: d.no_hp, p_kampus: d.kampus, p_jurusan: d.jurusan, p_nim: d.nim, p_jenjang: d.jenjang });
                if (error) { tombol('Simpan Profil', false); return msg('Gagal menyimpan: ' + error.message, false); }
                Object.keys(d).forEach(k => { AKUN.prof[k] = d[k] || null; });
                setUser(d.nama, subAkun(AKUN.user));
                tampilAkun(); perbaruiMenu();
                tombol('✓ Tersimpan', false);
                setTimeout(() => tombol('Simpan Profil', false), 1800);
            } catch (e) {
                tombol('Simpan Profil', false); msg('Gagal menyimpan: ' + (e && e.message || e), false);
            } finally { SIMPAN_JALAN = false; }
        }
        async function unduhHasil(path) {
            const w = window.open('', '_blank');
            const { data, error } = await db.storage.from('berkas').createSignedUrl(path, 300);
            if (error) { if (w) w.close(); return alert('Gagal membuka hasil: ' + error.message); }
            if (w) w.location = data.signedUrl; else location.href = data.signedUrl;
        }
        async function unduhHasilHK(path) {
            const w = window.open('', '_blank');
            const { data, error } = await db.storage.from('hasil-kerja').createSignedUrl(path, 300);
            if (error) { if (w) w.close(); return alert('Gagal membuka hasil: ' + error.message); }
            if (w) w.location = data.signedUrl; else location.href = data.signedUrl;
        }
        /* Bayar tagihan DOKU: link diminta lewat fungsi database ambil_link_bayar (hanya untuk pemilik pesanan yang belum lunas) */
        async function bayarOrder(id, btn, win) {
            const o = AKUN && AKUN.pesanan.find(x => x.id === id); if (!o) return;
            let w = win || null; if (!w) { try { w = window.open('', '_blank'); } catch (e) { w = null; } } /* dibuka dulu saat diklik agar tidak diblokir pop-up */
            const asli = btn ? btn.textContent : '';
            if (btn) { btn.disabled = true; btn.textContent = 'Menyiapkan pembayaran…'; }
            const batal = pesan => { if (w && !win) { try { w.close(); } catch (e) { } } alert(pesan); };
            try {
                const { data, error } = await db.rpc('ambil_link_bayar', { p_pesanan_id: String(id) });
                if (error) batal('Gagal menyiapkan pembayaran: ' + error.message);
                else if (!data || !/^https:\/\//i.test(data)) batal('Link pembayaran belum tersedia atau pesanan ini sudah lunas. Silakan hubungi admin EduService lewat WhatsApp.');
                else { pantauBayar(id); if (w && !w.closed) w.location.href = data; else location.href = data; }
            } catch (e) { batal('Gagal menyiapkan pembayaran. Periksa koneksi internet lalu coba lagi.'); }
            finally { if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = asli; } }
        }
        window.eduBayar = bayarOrder;
        function bukaInvoice(id) {
            const o = AKUN.pesanan.find(x => x.id === id); if (!o) return;
            const w = window.open('', '_blank'); if (!w) return alert('Izinkan pop-up browser untuk melihat invoice.');
            const lun = o.status_bayar === 'lunas', nama = AKUN.prof.nama || AKUN.user.email || '';
            w.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${noInv(o)}</title><style>body{font-family:'Plus Jakarta Sans',system-ui,sans-serif;color:#111827;margin:0;background:#f4f6fc}.in{max-width:720px;margin:24px auto;background:#fff;padding:40px;border-radius:16px}h1{margin:0;color:#1e4fb8}.r{display:flex;justify-content:space-between;gap:16px}table{width:100%;border-collapse:collapse;margin:28px 0}th,td{text-align:left;padding:12px;border-bottom:1px solid #e5e7f0}th{background:#f4f6fc;font-size:12px}.t{text-align:right}.st{display:inline-block;padding:6px 14px;border-radius:99px;font-weight:800;background:${lun ? '#dcf7f0' : '#fff4e0'};color:${lun ? '#0f766e' : '#b45309'}}button{background:#3b9bf0;color:#fff;border:0;padding:12px 22px;border-radius:12px;font-weight:700;cursor:pointer}@media print{body{background:#fff}.in{margin:0}.np{display:none}}</style></head><body><div class="in"><div class="r"><div><h1>EduService</h1><small>Solusi Jasa Pendidikan</small></div><div class="t"><b>INVOICE</b><br>${noInv(o)}<br><small>Diterbitkan ${tglID(o.dibuat)}</small></div></div><hr style="margin:24px 0;border:0;border-top:1px solid #e5e7f0"><div class="r"><div><small>DITAGIHKAN KEPADA</small><br><b>${eh(nama)}</b><br><small>${eh(emailTampil(AKUN.user.email))}</small></div><div class="t"><small>STATUS</small><br><span class="st">${lun ? 'LUNAS' : 'BELUM DIBAYAR'}</span></div></div><table><thead><tr><th>DESKRIPSI</th><th>NO. PESANAN</th><th class="t">JUMLAH</th></tr></thead><tbody><tr><td><b>${eh(o.layanan)}</b><br><small>${eh(o.judul)}</small></td><td>#${noOrd(o)}</td><td class="t">${rp(o.harga)}</td></tr></tbody><tfoot><tr><td colspan="2" class="t"><b>TOTAL</b></td><td class="t"><b>${rp(o.harga)}</b></td></tr></tfoot></table><p style="font-size:13px;color:#6b7280">${!lun && o.status !== 'batal' ? 'Bayar online lewat tombol di bawah. Status otomatis berubah menjadi LUNAS setelah pembayaran terkonfirmasi.' : 'Pembayaran dikonfirmasi melalui WhatsApp EduService.'} Simpan invoice ini sebagai bukti transaksi.</p><p class="np">${!lun && o.status !== 'batal' ? `<button style="background:#0f9d73;margin-right:8px" onclick="if(window.opener&&window.opener.eduBayar){window.opener.eduBayar(${o.id},this,window)}else{alert('Kembali ke halaman EduService lalu tekan Bayar Sekarang.')}">Bayar Sekarang</button>` : ''}<button onclick="window.print()">Cetak / Simpan PDF</button></p></div><\/body><\/html>`);
            w.document.close();
        }
        modalAkun.addEventListener('click', e => {
            if (e.target === modalAkun || e.target.closest('.ak-x')) return tutupAkun();
            const a = e.target.closest('[data-aksi]'); if (!a) return;
            const k = a.dataset.aksi;
            if (k === 'simpan') simpanProfil(a);
            else if (k === 'unduh') unduhHasil(a.dataset.path);
            else if (k === 'unduhhk') unduhHasilHK(a.dataset.path);
            else if (k === 'invoice') bukaInvoice(Number(a.dataset.id));
            else if (k === 'bayar') bayarOrder(Number(a.dataset.id), a);
            else if (k === 'rating') beriRating(Number(a.dataset.id));
            else if (k === 'komplain') ajukanKomplain(Number(a.dataset.id));
            else if (k === 'revisi') ajukanRevisi(Number(a.dataset.id));
            else if (k === 'selesai') nyatakanSelesai(Number(a.dataset.id));
            else if (k === 'foto') document.getElementById('pf-foto').click();
            else if (k === 'hapus-foto') hapusFoto();
            else if (k === 'chat') bukaChat(Number(a.dataset.id));
            else if (k === 'rw') {
                const L = AKUN.pesanan.filter(o => o.spesialis_id), o = L.find(x => !tuntas(x)) || L[0];
                if (!o) return alert('Belum ada karyawan yang mengambil tugas Anda. Chat terbuka otomatis setelah tugas diambil.');
                bukaRwChat(o.id);
            }
            else if (k === 'rw-buka') bukaRwChat(Number(a.dataset.id));
            else if (k === 'rw-daftar') { CHAT = CHAT_KOSONG(); RW = null; tampilAkun(); }
            else if (k === 'rw-kembali') { CHAT = CHAT_KOSONG(); RW = null; tampilAkun(); }
            else if (k === 'rw-balik') { CHAT = CHAT_KOSONG(); RW = null; tampilAkun(); }
            else if (k === 'kirim-chat') kirimChat();
            else if (k === 'lampir') { const fi = document.getElementById('ak-cf'); if (fi) fi.click(); }
            else if (k === 'ganti-sandi') gantiSandiAkun();
            else if (k === 'keluar-semua') keluarSemua();
            else if (k === 'ke-profil') bukaAkun('profil');
            else if (k === 'pesan') { tutupAkun(); location.hash = '#pesan'; }
        });
        modalAkun.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'ak-cin') { e.preventDefault(); kirimChat(); } });
        modalAkun.addEventListener('change', e => { if (e.target.id === 'st-wa') simpanPrivasi(e.target.checked); else if (e.target.id === 'ak-cf') { kirimLampiran(e.target.files[0]); e.target.value = ''; } else if (e.target.id === 'pf-foto') { unggahFoto(e.target.files[0]); e.target.value = ''; } });
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modalAkun.hidden) tutupAkun(); });
        ['profil', 'aktif', 'riwayat', 'pengaturan'].forEach((k, i) => {
            const it = homeRoot.querySelectorAll('.pp-i')[i];
            if (it) it.addEventListener('click', e => { e.preventDefault(); nuMenu.classList.remove('open'); bukaAkun(k); });
        });

        // Routing sederhana: tanpa hash = halaman depan, #masuk = login
        function route() {
            const map = { '#masuk': 'view-login', '#pesan': 'view-order', '#daftar': 'view-register' };
            const titles = { 'view-home': 'EduService – Solusi Jasa Pendidikan', 'view-login': 'Masuk – EduService', 'view-order': 'Form Pemesanan – EduService', 'view-register': 'Daftar – EduService' };
            if (location.hash === '#pesan' && !homePage.classList.contains('in')) {
                // Halaman pesan hanya untuk yang sudah masuk
                if (SESI_SIAP) { lInfo('Silakan masuk atau daftar terlebih dahulu untuk memesan jasa.'); location.hash = '#masuk'; }
                return;
            }
            if (location.hash === '#pesan' && AKUN && !AKUN.gagal && !profilLengkap(AKUN.prof)) {
                // Belum terverifikasi: arahkan ke Profil Saya & Kartu Pelajar untuk melengkapi data dulu
                location.hash = '';
                route();
                bukaAkun('profil');
                return;
            }
            const target = map[location.hash] || 'view-home';
            Object.keys(titles).forEach(id => document.getElementById(id).hidden = id !== target);
            document.title = titles[target];
            window.scrollTo(0, 0);
        }
        window.addEventListener('hashchange', () => { route(); renderGoogleButtons(); });
        route();
        renderGoogleButtons();
    
