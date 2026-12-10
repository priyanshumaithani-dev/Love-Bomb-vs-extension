using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace LoveBomb
{
    internal static class Native
    {
        [StructLayout(LayoutKind.Sequential)]
        internal struct Rect { public int Left, Top, Right, Bottom; }
        [DllImport("user32.dll")] internal static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] internal static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
        [DllImport("user32.dll")] internal static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
        [DllImport("user32.dll")] internal static extern bool IsWindow(IntPtr hwnd);
        [DllImport("user32.dll")] internal static extern bool IsIconic(IntPtr hwnd);
        [DllImport("user32.dll")] internal static extern int GetWindowLong(IntPtr hwnd, int index);
        [DllImport("user32.dll")] internal static extern int SetWindowLong(IntPtr hwnd, int index, int value);
        [DllImport("user32.dll")] internal static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int width, int height, uint flags);
        [DllImport("user32.dll")] internal static extern short GetAsyncKeyState(int key);
        [DllImport("user32.dll")] internal static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    }

    public static class HeartApplication
    {
        public static void Run(string editorPath, int parentId)
        {
            // Physical window bounds stay correct on mixed-DPI and negative-coordinate monitors.
            try { Native.SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
            Application app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
            HeartCanvas.WarmUp();
            HeartWindow overlay = null;
            DispatcherTimer lifetime = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
            lifetime.Tick += delegate {
                try { using (Process parent = Process.GetProcessById(parentId)) { if (parent.HasExited) app.Shutdown(); } }
                catch (ArgumentException) { app.Shutdown(); }
            };
            lifetime.Start();

            Thread reader = new Thread(delegate() {
                try
                {
                    string line;
                    while ((line = Console.ReadLine()) != null)
                    {
                        string command = line;
                        app.Dispatcher.BeginInvoke(new Action(delegate {
                            string request = "0";
                            try
                            {
                                string[] parts = command.Split('\t');
                                if (parts[0] == "exit") { app.Shutdown(); return; }
                                if (parts[0] == "stop") { if (overlay != null) overlay.Stop(); return; }
                                if (parts[0] != "burst" || parts.Length != 5) return;
                                request = long.Parse(parts[1], CultureInfo.InvariantCulture).ToString(CultureInfo.InvariantCulture);
                                double duration = double.Parse(parts[2], CultureInfo.InvariantCulture);
                                int count = int.Parse(parts[3], CultureInfo.InvariantCulture);
                                if (double.IsNaN(duration) || double.IsInfinity(duration) || duration < 3 || duration > 60 || count < 1 || count > 420)
                                    throw new ArgumentException("Invalid animation settings.");

                                IntPtr target = Native.GetForegroundWindow();
                                uint pid;
                                Native.GetWindowThreadProcessId(target, out pid);
                                using (Process editor = Process.GetProcessById((int)pid))
                                {
                                    if (!string.Equals(editor.MainModule.FileName, editorPath, StringComparison.OrdinalIgnoreCase))
                                        throw new InvalidOperationException("Focus your VS Code window, then click the heart again.");
                                }
                                if (overlay != null) overlay.Close();
                                bool reduced = parts[4] == "reduced" || (parts[4] == "auto" && !SystemParameters.ClientAreaAnimation);
                                overlay = new HeartWindow(target, request, duration, count, reduced);
                                overlay.Begin();
                                Console.WriteLine("started\t" + request);
                            }
                            catch (Exception error) { Console.WriteLine("error\t" + request + "\t" + error.Message.Replace('\n', ' ').Replace('\r', ' ')); }
                        }));
                    }
                }
                catch (IOException) { }
                finally { app.Dispatcher.BeginInvoke(new Action(delegate { app.Shutdown(); })); }
            });
            reader.IsBackground = true;
            reader.Start();
            Console.WriteLine("ready");
            app.Run();
            lifetime.Stop();
        }
    }

    internal sealed class HeartWindow : Window
    {
        private readonly IntPtr target;
        private readonly string request;
        private readonly double duration;
        private readonly HeartCanvas canvas;
        private readonly Stopwatch clock = new Stopwatch();
        private readonly DispatcherTimer follow = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(32) };
        private IntPtr handle;
        private Native.Rect lastRect;
        private bool stopped;
        private bool escapeDown;
        private TimeSpan lastFrame;

        internal HeartWindow(IntPtr target, string request, double duration, int count, bool reduced)
        {
            this.target = target;
            this.request = request;
            this.duration = duration;
            Title = "Love Bomb Hearts";
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            AllowsTransparency = true;
            Background = Brushes.Transparent;
            ShowInTaskbar = false;
            ShowActivated = false;
            Focusable = false;
            IsHitTestVisible = false;
            Topmost = true;
            Width = Height = 1;
            canvas = new HeartCanvas(count, reduced);
            Content = canvas;
            new WindowInteropHelper(this).Owner = target;
            SourceInitialized += delegate {
                handle = new WindowInteropHelper(this).Handle;
                // WS_EX_TRANSPARENT | TOOLWINDOW | NOACTIVATE: clicks and focus stay in the editor.
                Native.SetWindowLong(handle, -20, Native.GetWindowLong(handle, -20) | 0x20 | 0x80 | 0x08000000);
            };
            follow.Tick += Follow;
            Closed += delegate {
                follow.Stop();
                CompositionTarget.Rendering -= Render;
                clock.Stop();
            };
        }

        internal void Begin()
        {
            Show();
            MoveWithTarget();
            // Ignore an Escape key held before the animation started.
            escapeDown = (Native.GetAsyncKeyState(0x1B) & 0x8000) != 0;
            clock.Start();
            CompositionTarget.Rendering += Render;
            follow.Start();
        }

        internal void Stop()
        {
            if (stopped) return;
            stopped = true;
            Close();
            Console.WriteLine("finished\t" + request);
        }

        private void Follow(object sender, EventArgs args)
        {
            if (!Native.IsWindow(target) || clock.Elapsed.TotalSeconds >= duration) { Stop(); return; }
            bool focused = Native.GetForegroundWindow() == target && !Native.IsIconic(target);
            if (focused)
            {
                if (!IsVisible) Show();
                MoveWithTarget();
                bool pressed = (Native.GetAsyncKeyState(0x1B) & 0x8000) != 0;
                if (pressed && !escapeDown) { Stop(); return; }
                escapeDown = pressed;
            }
            else if (IsVisible) Hide();
        }

        private void MoveWithTarget()
        {
            Native.Rect rect;
            if (!Native.GetWindowRect(target, out rect)) return;
            if (rect.Left == lastRect.Left && rect.Top == lastRect.Top && rect.Right == lastRect.Right && rect.Bottom == lastRect.Bottom) return;
            lastRect = rect;
            // SWP_NOACTIVATE keeps typing uninterrupted. HWND_TOPMOST never takes keyboard focus.
            Native.SetWindowPos(handle, new IntPtr(-1), rect.Left, rect.Top,
                Math.Max(1, rect.Right - rect.Left), Math.Max(1, rect.Bottom - rect.Top), 0x0010);
        }

        private void Render(object sender, EventArgs args)
        {
            if (!IsVisible) return;
            RenderingEventArgs frame = args as RenderingEventArgs;
            if (frame != null && frame.RenderingTime == lastFrame) return;
            if (frame != null) lastFrame = frame.RenderingTime;
            double seconds = clock.Elapsed.TotalSeconds;
            canvas.Update(seconds, Math.Min(1, seconds / 0.85) * Math.Min(1, Math.Max(0, (duration - seconds) / 1.6)));
        }
    }

    internal sealed class HeartCanvas : FrameworkElement
    {
        private sealed class Particle
        {
            internal double X, Y, Size, Speed, Phase, Spin, Alpha;
            internal MatrixTransform Transform;
        }

        private readonly List<Particle> particles = new List<Particle>();
        private readonly ContainerVisual root = new ContainerVisual();
        private static readonly BitmapSource[] sprites = BuildSprites();
        private readonly bool reduced;

        internal static void WarmUp() { GC.KeepAlive(sprites); }

        internal HeartCanvas(int count, bool reduced)
        {
            this.reduced = reduced;
            IsHitTestVisible = false;
            ClipToBounds = true;
            AddVisualChild(root);
            RenderOptions.SetBitmapScalingMode(this, BitmapScalingMode.LowQuality);
            Random random = new Random();
            int total = reduced ? Math.Min(40, count) : count;
            for (int i = 0; i < total; i++)
            {
                Particle particle = new Particle {
                    X = random.NextDouble(), Y = random.NextDouble(),
                    Size = 0.48 + Math.Pow(random.NextDouble(), 1.8) * 2.0,
                    Speed = 26 + random.NextDouble() * 45,
                    Phase = random.NextDouble() * Math.PI * 2,
                    Spin = (random.NextDouble() - 0.5) * 18,
                    Alpha = 0.38 + random.NextDouble() * 0.50,
                    Transform = new MatrixTransform()
                };
                DrawingVisual visual = new DrawingVisual { Transform = particle.Transform, Opacity = particle.Alpha };
                using (DrawingContext dc = visual.RenderOpen())
                    dc.DrawImage(sprites[i % 9 == 0 ? sprites.Length - 1 : random.Next(sprites.Length - 1)], new Rect(-16, -16, 32, 32));
                particles.Add(particle);
                root.Children.Add(visual);
            }
            root.Opacity = 0;
        }

        protected override int VisualChildrenCount { get { return 1; } }
        protected override Visual GetVisualChild(int index)
        {
            if (index != 0) throw new ArgumentOutOfRangeException("index");
            return root;
        }

        // Rasterize each gradient/glint once. Frames move existing textured visuals;
        // they never rebuild geometry, draw instructions, or transform objects.
        private static BitmapSource[] BuildSprites()
        {
            Geometry heart = Geometry.Parse("M 0,9 C -3,6 -11,0 -11,-5 C -11,-12 -3,-14 0,-7 C 3,-14 11,-12 11,-5 C 11,0 3,6 0,9 Z");
            Geometry sparkle = Geometry.Parse("M 0,-8 Q 1,-1 6,0 Q 1,1 0,8 Q -1,1 -6,0 Q -1,-1 0,-8 Z");
            Brush glint = new SolidColorBrush(Color.FromArgb(155, 255, 242, 249));
            heart.Freeze(); sparkle.Freeze(); glint.Freeze();
            string[] colors = { "#FF79B0", "#FF9CC8", "#F75D9C", "#FFC2DD", "#F58AB8", "#FFADD2", "#E879B5" };
            BitmapSource[] images = new BitmapSource[colors.Length + 1];
            for (int i = 0; i < images.Length; i++)
            {
                Color color = (Color)ColorConverter.ConvertFromString(colors[i % colors.Length]);
                LinearGradientBrush brush = new LinearGradientBrush();
                brush.StartPoint = new Point(0.15, 0); brush.EndPoint = new Point(0.8, 1);
                brush.GradientStops.Add(new GradientStop(Color.FromRgb(255, 216, 234), 0));
                brush.GradientStops.Add(new GradientStop(color, 0.42));
                brush.GradientStops.Add(new GradientStop(color, 1));
                brush.Freeze();
                DrawingVisual sprite = new DrawingVisual();
                using (DrawingContext dc = sprite.RenderOpen())
                {
                    dc.PushTransform(new ScaleTransform(3, 3));
                    dc.PushTransform(new TranslateTransform(16, 16));
                    dc.DrawGeometry(brush, null, i == colors.Length ? sparkle : heart);
                    if (i != colors.Length) dc.DrawEllipse(glint, null, new Point(-5, -6), 1.6, 2.3);
                    dc.Pop(); dc.Pop();
                }
                RenderTargetBitmap image = new RenderTargetBitmap(96, 96, 96, 96, PixelFormats.Pbgra32);
                image.Render(sprite); image.Freeze(); images[i] = image;
            }
            return images;
        }

        internal void Update(double seconds, double fade)
        {
            double width = ActualWidth, height = ActualHeight;
            if (width <= 0 || height <= 0) return;
            root.Opacity = Math.Max(0, Math.Min(1, fade));
            double motionTime = reduced ? seconds * 0.035 : seconds;
            foreach (Particle p in particles)
            {
                double travel = motionTime * p.Speed;
                double y = ((p.Y * (height + 150) - travel) % (height + 150) + height + 150) % (height + 150) - 75;
                double x = p.X * width + Math.Sin(motionTime * 0.75 + p.Phase) * (reduced ? 3 : 22);
                double flutter = reduced ? 1 : 0.94 + Math.Sin(seconds * 1.2 + p.Phase) * 0.06;
                Matrix transform = Matrix.Identity;
                transform.Scale(p.Size * flutter, p.Size);
                transform.Rotate(Math.Sin(motionTime * 0.6 + p.Phase) * 18 + p.Spin);
                transform.Translate(x, y);
                p.Transform.Matrix = transform;
            }
        }
    }
}
