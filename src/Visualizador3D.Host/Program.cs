// Visualizador 3D — Copyright (c) 2026 Antonio Vieira. Todos os direitos reservados.
// Software proprietário: proibido copiar, modificar ou distribuir sem autorização. Veja LICENSE.

using System;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Visualizador3D
{
    /// <summary>
    /// Janela da prévia 3D. É aberta pelo previsualizador (Visualizador3D.dll) e se encaixa como
    /// "filha" dentro do painel de visualização do Explorador.
    /// Uso: Visualizador3D.Host.exe "arquivo" hwndPai x y largura altura
    /// </summary>
    internal static class Program
    {
        [STAThread]
        private static int Main(string[] args)
        {
            AppDomain.CurrentDomain.UnhandledException += (s, e) => Log("ERRO não tratado: " + e.ExceptionObject);
            Application.ThreadException += (s, e) => Log("ERRO na interface: " + e.Exception);
            try { Native.SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { } // por monitor (v2), como o Explorador

            if (args.Length < 6) { Log("Argumentos insuficientes: " + string.Join(" | ", args)); return 1; }
            var file = args[0];
            var parent = new IntPtr(long.Parse(args[1]));
            var rect = new Rectangle(int.Parse(args[2]), int.Parse(args[3]), int.Parse(args[4]), int.Parse(args[5]));
            Log("Iniciando: " + file + " pai=" + parent + " " + rect);

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new JanelaPrevia(file, parent, rect));
            Log("Fim");
            return 0;
        }

        internal static void Log(string t) => Registro.Log("janela", t);
    }

    internal sealed class JanelaPrevia : Form
    {
        private const string AppHost = "app.visualizador3d.example";
        private const string ModelHost = "modelo.visualizador3d.example";
        private static readonly Color Fundo = Color.FromArgb(28, 31, 38);

        private readonly string _file;
        private readonly IntPtr _parent;
        private readonly Label _msg;
        private readonly Timer _vigia;
        private WebView2 _web;

        public JanelaPrevia(string file, IntPtr parent, Rectangle rect)
        {
            _file = file;
            _parent = parent;
            Text = Native.TituloJanela;
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            BackColor = Fundo;
            Bounds = new Rectangle(-32000, -32000, Math.Max(rect.Width, 10), Math.Max(rect.Height, 10));

            _msg = new Label
            {
                Dock = DockStyle.Fill,
                TextAlign = ContentAlignment.MiddleCenter,
                ForeColor = Color.Gainsboro,
                BackColor = Fundo,
                Font = new Font("Segoe UI", 9f),
                Text = "Carregando prévia 3D…",
            };
            Controls.Add(_msg);

            // fecha sozinho se o painel do Explorador sumir
            // Acompanha o painel do Explorador: fecha se ele sumir e ocupa sempre o painel inteiro
            // (o Explorador costuma avisar o tamanho só depois, então medimos nós mesmos).
            _vigia = new Timer { Interval = 200 };
            _vigia.Tick += (s, e) =>
            {
                if (!Native.IsWindow(_parent)) { Close(); return; }
                if (!_encaixada) { if (_tentativas < 50) Encaixar(); else Close(); return; }
                Ajustar();
            };
            _vigia.Start();
        }

        private bool _encaixada;
        private int _tentativas;

        // A janela nasce escondida e sem "pai"; depois é encaixada no painel com SetParent.
        // (Criar já como filha de uma janela do Explorador falha às vezes com "Erro ao criar identificador de janela".)
        protected override CreateParams CreateParams
        {
            get
            {
                const int WS_POPUP = unchecked((int)0x80000000), WS_CLIPCHILDREN = 0x02000000;
                const int WS_EX_TOOLWINDOW = 0x80, WS_EX_NOPARENTNOTIFY = 0x4;
                var cp = base.CreateParams;
                cp.Style = WS_POPUP | WS_CLIPCHILDREN;
                cp.ExStyle = WS_EX_TOOLWINDOW | WS_EX_NOPARENTNOTIFY;
                cp.Parent = IntPtr.Zero;
                return cp;
            }
        }

        protected override void SetVisibleCore(bool value)
        {
            // só aparece depois de encaixada no painel
            if (value && !_encaixada)
            {
                var _ = Handle; // garante que a janela existe
                Encaixar();
                if (!_encaixada) { base.SetVisibleCore(false); return; }
            }
            base.SetVisibleCore(value);
        }

        private void Encaixar()
        {
            if (_encaixada || !IsHandleCreated) return;
            _tentativas++;
            const int GWL_STYLE = -16;
            const long WS_CHILD = 0x40000000, WS_VISIBLE = 0x10000000, WS_CLIPCHILDREN = 0x02000000, WS_CLIPSIBLINGS = 0x04000000;
            Native.SetWindowLongPtr(Handle, GWL_STYLE, new IntPtr(WS_CHILD | WS_VISIBLE | WS_CLIPCHILDREN | WS_CLIPSIBLINGS));
            if (Native.SetParent(Handle, _parent) == IntPtr.Zero)
            {
                var err = System.Runtime.InteropServices.Marshal.GetLastWin32Error();
                Program.Log("SetParent falhou (tentativa " + _tentativas + ", erro " + err + ")");
                return; // o vigia tenta de novo
            }
            _encaixada = true;
            Program.Log("Encaixada no painel (tentativa " + _tentativas + ")");
            Ajustar();
            if (!Visible) BeginInvoke(new Action(() => Visible = true));
            Shown_Primeira();
        }

        private void Ajustar()
        {
            if (Native.GetClientRect(_parent, out var r))
            {
                var alvo = new Rectangle(0, 0, r.Right - r.Left, r.Bottom - r.Top);
                if (alvo.Width > 0 && alvo.Height > 0)
                    Native.SetWindowPos(Handle, IntPtr.Zero, 0, 0, alvo.Width, alvo.Height, Native.SWP_NOZORDER | Native.SWP_NOACTIVATE | Native.SWP_SHOWWINDOW);
            }
        }

        private bool _abriu;
        private async void Shown_Primeira()
        {
            if (_abriu) return;
            _abriu = true;
            try { await AbrirAsync(); }
            catch (Exception ex)
            {
                Program.Log("ERRO: " + ex);
                Mensagem(ex is WebView2RuntimeNotFoundException
                    ? "Para mostrar o 3D é preciso o \"Microsoft Edge WebView2 Runtime\".\nBaixe em: go.microsoft.com/fwlink/p/?LinkId=2124703"
                    : "Não foi possível mostrar a prévia 3D.\n" + ex.GetType().Name + ": " + ex.Message);
            }
        }

        private async Task AbrirAsync()
        {
            var dir = AppDomain.CurrentDomain.BaseDirectory;
            CoreWebView2Environment.SetLoaderDllFolderPath(dir);
            var dados = Path.Combine(Native.LocalAppDataLow(), "Visualizador3D", "WebView2");
            Directory.CreateDirectory(dados);
            var env = await CoreWebView2Environment.CreateAsync(null, dados);
            Program.Log("WebView2 " + env.BrowserVersionString);

            _web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Fundo };
            Controls.Add(_web);
            _msg.BringToFront();
            await _web.EnsureCoreWebView2Async(env);

            var core = _web.CoreWebView2;
            var s = core.Settings;
            s.AreDevToolsEnabled = false;
            s.AreDefaultContextMenusEnabled = false;
            s.IsStatusBarEnabled = false;
            s.IsZoomControlEnabled = false;
            s.AreBrowserAcceleratorKeysEnabled = false;
            s.IsWebMessageEnabled = false;

            core.SetVirtualHostNameToFolderMapping(AppHost, Path.Combine(dir, "viewer"), CoreWebView2HostResourceAccessKind.Allow);
            core.SetVirtualHostNameToFolderMapping(ModelHost, Path.GetDirectoryName(_file), CoreWebView2HostResourceAccessKind.Allow);
            core.NavigationStarting += (o, e) =>
            {
                if (!e.Uri.StartsWith("https://" + AppHost + "/", StringComparison.OrdinalIgnoreCase)) e.Cancel = true;
            };
            core.NavigationCompleted += (o, e) =>
            {
                Program.Log("Página carregada ok=" + e.IsSuccess + " status=" + e.WebErrorStatus);
                if (e.IsSuccess) _msg.Visible = false;
                else Mensagem("Não foi possível abrir a prévia 3D (" + e.WebErrorStatus + ").");
            };
            core.ProcessFailed += (o, e) =>
            {
                Program.Log("Processo do WebView2 falhou: " + e.ProcessFailedKind);
                Mensagem("A prévia 3D parou (" + e.ProcessFailedKind + "). Clique no arquivo de novo.");
            };
            core.NewWindowRequested += (o, e) => e.Handled = true;

            var name = Path.GetFileName(_file);
            var src = "https://" + ModelHost + "/" + Uri.EscapeDataString(name);
            var url = "https://" + AppHost + "/viewer.html?src=" + Uri.EscapeDataString(src)
                      + "&name=" + Uri.EscapeDataString(name)
                      + "&tema=" + (TemaClaro() ? "claro" : "escuro");
            Program.Log("Abrindo " + url);
            core.Navigate(url);
        }

        private void Mensagem(string t)
        {
            _msg.Text = t;
            _msg.Visible = true;
            _msg.BringToFront();
        }

        private static bool TemaClaro()
        {
            try
            {
                using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"))
                    return k?.GetValue("AppsUseLightTheme") is int v && v == 1;
            }
            catch { return false; }
        }

        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            _vigia.Stop();
            try { _web?.Dispose(); } catch { }
            base.OnFormClosed(e);
        }
    }
}
