// Visualizador 3D — Copyright (c) 2026 Antonio Vieira. Todos os direitos reservados.
// Software proprietário: proibido copiar, modificar ou distribuir sem autorização. Veja LICENSE.

using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Visualizador3D
{
    /// <summary>
    /// Previsualizador do Explorador de Arquivos: mostra modelos 3D (34 formatos: GLB, FBX, STL, STEP, IFC, USDZ, splats...)
    /// no painel de visualização, com rotação pelo mouse.
    /// </summary>
    [ComVisible(true)]
    [Guid(ClsId)]
    [ClassInterface(ClassInterfaceType.None)]
    [ProgId("Visualizador3D.PreviewHandler")]
    public sealed class PreviewHandler : IPreviewHandler, IInitializeWithFile, IObjectWithSite, IOleWindow
    {
        public const string ClsId = "96af3bea-6c7d-4126-8ea1-a347e5b20d2f";
        private const string AppHost = "app.visualizador3d.example";
        private const string ModelHost = "modelo.visualizador3d.example";
        private const uint S_OK = 0, S_FALSE = 1;

        private static readonly string InstallDir = Path.GetDirectoryName(new Uri(typeof(PreviewHandler).Assembly.CodeBase).LocalPath);

        static PreviewHandler()
        {
            Log("Carregado de " + InstallDir + " (versão " + typeof(PreviewHandler).Assembly.GetName().Version + ")");
            AppDomain.CurrentDomain.UnhandledException += (s, e) => Log("ERRO não tratado: " + e.ExceptionObject);
            // O processo anfitrião (prevhost.exe) fica em outra pasta: as DLLs vizinhas precisam ser achadas aqui.
            AppDomain.CurrentDomain.AssemblyResolve += (s, e) =>
            {
                var name = new AssemblyName(e.Name).Name + ".dll";
                var path = Path.Combine(InstallDir, name);
                return File.Exists(path) ? Assembly.LoadFrom(path) : null;
            };
        }

        private string _filePath;
        private object _site;
        private IntPtr _parent;
        private Rectangle _bounds;
        private Control _host;
        private WebView2 _web;

        // ---------- IInitializeWithFile ----------
        public void Initialize(string pszFilePath, uint grfMode)
        {
            _filePath = pszFilePath;
            Log("Initialize: " + pszFilePath);
        }

        // ---------- IPreviewHandler ----------
        public void SetWindow(IntPtr hwnd, ref RECT rect)
        {
            Log("SetWindow " + rect.Left + "," + rect.Top + "," + rect.Right + "," + rect.Bottom);
            _parent = hwnd;
            _bounds = rect.ToRectangle();
            if (_host != null)
            {
                Native.SetParent(_host.Handle, _parent);
                _host.Bounds = _bounds;
            }
        }

        public void SetRect(ref RECT rect)
        {
            _bounds = rect.ToRectangle();
            if (_host != null) _host.Bounds = _bounds;
        }

        public void DoPreview()
        {
            try { DoPreviewCore(); }
            catch (Exception ex) { Log("DoPreview ERRO: " + ex); ShowError(ex); }
        }

        private void DoPreviewCore()
        {
            Log("DoPreview (thread " + Thread.CurrentThread.ManagedThreadId + ", " + Thread.CurrentThread.GetApartmentState() + ")");
            // O prevhost.exe não instala um contexto de sincronização: sem isto, o "await" voltaria
            // em outra thread e o WebView2 falharia em silêncio (painel escuro e vazio).
            if (!(SynchronizationContext.Current is WindowsFormsSynchronizationContext))
                SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());
            if (_host == null)
            {
                _host = new Panel { BackColor = Color.FromArgb(28, 31, 38) };
                _host.CreateControl();
                Native.SetParent(_host.Handle, _parent);
                _host.Bounds = _bounds;
                _host.Visible = true;
            }
            ShowMessage("Carregando prévia 3D…");
            _ = ShowAsync();
        }

        public void Unload()
        {
            try { _web?.Dispose(); } catch { }
            try { _host?.Dispose(); } catch { }
            _msg = null;
            _web = null;
            _host = null;
            _filePath = null;
        }

        public void SetFocus() => _web?.Focus();

        public void QueryFocus(out IntPtr phwnd) => phwnd = Native.GetFocus();

        public uint TranslateAccelerator(ref MSG pmsg)
        {
            if (_site is IPreviewHandlerFrame frame) return frame.TranslateAccelerator(ref pmsg);
            return S_FALSE;
        }

        // ---------- IObjectWithSite ----------
        public void SetSite(object pUnkSite) => _site = pUnkSite;

        public void GetSite(ref Guid riid, out object ppvSite) => ppvSite = _site;

        // ---------- IOleWindow ----------
        public void GetWindow(out IntPtr phwnd) => phwnd = _host?.Handle ?? IntPtr.Zero;

        public void ContextSensitiveHelp(bool fEnterMode) { }

        // ---------- WebView2 ----------
        private async Task ShowAsync()
        {
            var file = _filePath;
            if (string.IsNullOrEmpty(file)) return;
            try
            {
                CoreWebView2Environment.SetLoaderDllFolderPath(InstallDir);
                var dataDir = Path.Combine(Native.LocalAppDataLow(), "Visualizador3D", "WebView2");
                Directory.CreateDirectory(dataDir);
                Log("Criando WebView2 em " + dataDir);
                var env = await CoreWebView2Environment.CreateAsync(null, dataDir);
                Log("Ambiente WebView2 " + env.BrowserVersionString);

                _web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(28, 31, 38) };
                _host.Controls.Add(_web);
                await _web.EnsureCoreWebView2Async(env);
                if (_web == null) return; // descarregado no meio do caminho

                var core = _web.CoreWebView2;
                var s = core.Settings;
                s.AreDevToolsEnabled = false;
                s.AreDefaultContextMenusEnabled = false;
                s.IsStatusBarEnabled = false;
                s.IsZoomControlEnabled = false;
                s.AreBrowserAcceleratorKeysEnabled = false;
                s.IsWebMessageEnabled = false;

                var viewerDir = Path.Combine(InstallDir, "viewer");
                var modelDir = Path.GetDirectoryName(file);

                // Duas "pastas virtuais": o visualizador e a pasta do arquivo aberto (só leitura).
                core.SetVirtualHostNameToFolderMapping(AppHost, viewerDir, CoreWebView2HostResourceAccessKind.Allow);
                core.SetVirtualHostNameToFolderMapping(ModelHost, modelDir, CoreWebView2HostResourceAccessKind.Allow);
                core.NavigationStarting += (o, e) =>
                {
                    if (!e.Uri.StartsWith("https://" + AppHost + "/", StringComparison.OrdinalIgnoreCase)) e.Cancel = true;
                };
                core.NavigationCompleted += (o, e) =>
                {
                    Log("NavigationCompleted ok=" + e.IsSuccess + " status=" + e.WebErrorStatus);
                    if (e.IsSuccess) RemoveMessage();
                    else ShowMessage("Não foi possível abrir a prévia 3D (" + e.WebErrorStatus + ").");
                };
                core.ProcessFailed += (o, e) => ShowMessage("A prévia 3D parou (" + e.ProcessFailedKind + "). Clique no arquivo de novo.");
                core.NewWindowRequested += (o, e) => e.Handled = true;

                var name = Path.GetFileName(file);
                var src = "https://" + ModelHost + "/" + Uri.EscapeDataString(name);
                var url = "https://" + AppHost + "/viewer.html?src=" + Uri.EscapeDataString(src)
                          + "&name=" + Uri.EscapeDataString(name)
                          + "&tema=" + (WindowsUsesLightTheme() ? "claro" : "escuro");
                Log("Navigate " + url);
                core.Navigate(url);
            }
            catch (Exception ex)
            {
                Log("ShowAsync ERRO: " + ex);
                ShowError(ex);
            }
        }

        private static bool WindowsUsesLightTheme()
        {
            try
            {
                using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"))
                    return k?.GetValue("AppsUseLightTheme") is int v && v == 1;
            }
            catch { return false; }
        }

        private Label _msg;

        internal static void Log(string text)
        {
            try
            {
                // LocalLow: única pasta em que o prevhost.exe (baixa integridade) consegue escrever
                var dir = Path.Combine(Native.LocalAppDataLow(), "Visualizador3D");
                Directory.CreateDirectory(dir);
                var f = Path.Combine(dir, "log.txt");
                if (File.Exists(f) && new FileInfo(f).Length > 200_000) File.Delete(f);
                File.AppendAllText(f, DateTime.Now.ToString("HH:mm:ss.fff") + "  " + text + Environment.NewLine);
            }
            catch { }
        }

        private void OnUi(Action a)
        {
            var h = _host;
            if (h == null || h.IsDisposed) return;
            if (h.InvokeRequired) { try { h.BeginInvoke(a); } catch { } }
            else a();
        }

        private void ShowMessage(string text) => OnUi(() =>
        {
            if (_msg == null)
            {
                _msg = new Label
                {
                    Dock = DockStyle.Fill,
                    TextAlign = ContentAlignment.MiddleCenter,
                    ForeColor = Color.Gainsboro,
                    BackColor = Color.FromArgb(28, 31, 38),
                    Font = new Font("Segoe UI", 9f),
                };
                _host.Controls.Add(_msg);
            }
            _msg.Text = text;
            _msg.Visible = true;
            _msg.BringToFront();
        });

        private void RemoveMessage() => OnUi(() => { if (_msg != null) _msg.Visible = false; });

        private void ShowError(Exception ex)
        {
            ShowMessage(ex is WebView2RuntimeNotFoundException
                ? "Para mostrar o 3D é preciso o \"Microsoft Edge WebView2 Runtime\".\nBaixe em: go.microsoft.com/fwlink/p/?LinkId=2124703"
                : "Não foi possível mostrar a prévia 3D.\n" + ex.GetType().Name + ": " + ex.Message);
        }
    }
}
