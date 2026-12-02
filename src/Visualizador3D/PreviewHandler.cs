// Visualizador 3D — Copyright (c) 2026 Antonio Vieira. Todos os direitos reservados.
// Software proprietário: proibido copiar, modificar ou distribuir sem autorização. Veja LICENSE.

using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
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
        private const string Host = "v3d.example";
        private const uint S_OK = 0, S_FALSE = 1;

        private static readonly string InstallDir = Path.GetDirectoryName(new Uri(typeof(PreviewHandler).Assembly.CodeBase).LocalPath);

        static PreviewHandler()
        {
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
        public void Initialize(string pszFilePath, uint grfMode) => _filePath = pszFilePath;

        // ---------- IPreviewHandler ----------
        public void SetWindow(IntPtr hwnd, ref RECT rect)
        {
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
            if (_host == null)
            {
                _host = new Panel { BackColor = Color.FromArgb(28, 31, 38) };
                _host.CreateControl();
                Native.SetParent(_host.Handle, _parent);
                _host.Bounds = _bounds;
                _host.Visible = true;
            }
            _ = ShowAsync();
        }

        public void Unload()
        {
            try { _web?.Dispose(); } catch { }
            try { _host?.Dispose(); } catch { }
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
                var env = await CoreWebView2Environment.CreateAsync(null, dataDir);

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

                core.AddWebResourceRequestedFilter("https://" + Host + "/*", CoreWebView2WebResourceContext.All);
                core.WebResourceRequested += (o, e) => e.Response = Serve(env, e.Request.Uri, viewerDir, modelDir);
                core.NavigationStarting += (o, e) =>
                {
                    if (!e.Uri.StartsWith("https://" + Host + "/app/", StringComparison.OrdinalIgnoreCase)) e.Cancel = true;
                };
                core.NewWindowRequested += (o, e) => e.Handled = true;

                var name = Path.GetFileName(file);
                var src = "https://" + Host + "/m/" + Uri.EscapeDataString(name);
                var url = "https://" + Host + "/app/viewer.html?src=" + Uri.EscapeDataString(src)
                          + "&name=" + Uri.EscapeDataString(name)
                          + "&tema=" + (WindowsUsesLightTheme() ? "claro" : "escuro");
                core.Navigate(url);
            }
            catch (Exception ex)
            {
                ShowError(ex);
            }
        }

        private static CoreWebView2WebResourceResponse Serve(CoreWebView2Environment env, string requestUri, string viewerDir, string modelDir)
        {
            try
            {
                var uri = new Uri(requestUri);
                var path = Uri.UnescapeDataString(uri.AbsolutePath);
                string root, rel;
                if (path.StartsWith("/app/", StringComparison.Ordinal)) { root = viewerDir; rel = path.Substring(5); }
                else if (path.StartsWith("/m/", StringComparison.Ordinal)) { root = modelDir; rel = path.Substring(3); }
                else return NotFound(env);

                var rootFull = Path.GetFullPath(root).TrimEnd('\\') + "\\";
                var full = Path.GetFullPath(Path.Combine(rootFull, rel.Replace('/', '\\')));
                if (!full.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase) || !File.Exists(full)) return NotFound(env);

                var stream = new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                var headers = "Content-Type: " + MimeOf(full) + "\r\nAccess-Control-Allow-Origin: *\r\nCache-Control: no-store";
                return env.CreateWebResourceResponse(stream, 200, "OK", headers);
            }
            catch
            {
                return NotFound(env);
            }
        }

        private static CoreWebView2WebResourceResponse NotFound(CoreWebView2Environment env) =>
            env.CreateWebResourceResponse(null, 404, "Not Found", "Content-Type: text/plain");

        private static string MimeOf(string path)
        {
            switch (Path.GetExtension(path).ToLowerInvariant())
            {
                case ".html": return "text/html; charset=utf-8";
                case ".js": return "text/javascript; charset=utf-8";
                case ".wasm": return "application/wasm";
                case ".json":
                case ".gltf": return "model/gltf+json";
                case ".glb": return "model/gltf-binary";
                case ".png": return "image/png";
                case ".jpg":
                case ".jpeg": return "image/jpeg";
                case ".webp": return "image/webp";
                case ".ktx2": return "image/ktx2";
                case ".mtl":
                case ".obj":
                case ".dae":
                case ".txt": return "text/plain; charset=utf-8";
                default: return "application/octet-stream";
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

        private void ShowError(Exception ex)
        {
            if (_host == null) return;
            var msg = ex is WebView2RuntimeNotFoundException
                ? "Para mostrar o 3D é preciso o \"Microsoft Edge WebView2 Runtime\".\nBaixe em: go.microsoft.com/fwlink/p/?LinkId=2124703"
                : "Não foi possível mostrar a prévia 3D.\n" + ex.Message;
            _host.Controls.Clear();
            _host.Controls.Add(new Label
            {
                Text = msg,
                Dock = DockStyle.Fill,
                TextAlign = ContentAlignment.MiddleCenter,
                ForeColor = Color.Gainsboro,
                BackColor = Color.FromArgb(28, 31, 38),
                Font = new Font("Segoe UI", 9f)
            });
        }
    }
}
