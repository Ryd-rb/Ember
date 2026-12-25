// An explicit, local review of one submitted Vulkan frame. The editor never
// reads a desktop, window, clipboard or game process. Nothing is saved on Cancel.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

internal static class Areas {
    internal static Rectangle Fit(Size source, Rectangle box) {
        double scale = Math.Min((double)box.Width / source.Width, (double)box.Height / source.Height);
        int w = Math.Max(1, (int)Math.Round(source.Width * scale));
        int h = Math.Max(1, (int)Math.Round(source.Height * scale));
        return new Rectangle(box.Left + (box.Width - w) / 2, box.Top + (box.Height - h) / 2, w, h);
    }

    static int Project(int value, int start, int span, int length) {
        return Math.Max(0, Math.Min(length, (int)Math.Round((double)(value - start) * length / span)));
    }

    internal static Rectangle FromDrag(Size source, Rectangle box, Point a, Point b, int tap) {
        // A tap selects a point. A straight swipe selects a narrow strip
        // instead of silently losing a zero-width or zero-height mark.
        if (Math.Abs(a.X - b.X) < 5) { b.X = a.X + tap; a.X -= tap; }
        if (Math.Abs(a.Y - b.Y) < 5) { b.Y = a.Y + tap; a.Y -= tap; }
        int x = Project(Math.Min(a.X, b.X), box.X, box.Width, source.Width);
        int y = Project(Math.Min(a.Y, b.Y), box.Y, box.Height, source.Height);
        return Rectangle.FromLTRB(x, y,
            Project(Math.Max(a.X, b.X), box.X, box.Width, source.Width),
            Project(Math.Max(a.Y, b.Y), box.Y, box.Height, source.Height));
    }
}

internal sealed class Review : Form {
    readonly Bitmap frame;
    readonly int[] state;
    readonly List<Rectangle> marks = new List<Rectangle>();
    readonly Panel bar = new Panel();
    readonly TextBox note = new TextBox();
    readonly Label hint = new Label();
    readonly Button undo, write, send, cancel;
    readonly int unit;
    Point? anchor;
    Point current;
    bool saving;
    Rectangle viewport;
    readonly Color accent = Color.FromArgb(255, 195, 79);
    readonly Color background = Color.FromArgb(16, 23, 36);

    Button ActionButton(string caption, EventHandler click) {
        Button b = new Button();
        b.Text = caption;
        b.FlatStyle = FlatStyle.Flat;
        b.FlatAppearance.BorderSize = 0;
        b.BackColor = Color.FromArgb(47, 63, 84);
        b.ForeColor = Color.White;
        b.Click += click;
        bar.Controls.Add(b);
        return b;
    }

    Review(Bitmap image, int[] words) {
        frame = image;
        state = words;
        Text = "Ember  /  Report  /  Game paused";
        BackColor = background;
        ForeColor = Color.White;
        DoubleBuffered = true;
        KeyPreview = true;
        ResizeRedraw = true;
        AutoScaleMode = AutoScaleMode.None;
        using (Graphics g = CreateGraphics()) unit = Math.Max(44, (int)(g.DpiX * .48));
        Font = new Font("Segoe UI", 11, FontStyle.Regular);
        MinimumSize = new Size(640, 380);
        bar.BackColor = background;
        bar.Controls.Add(hint);
        Controls.Add(bar);
        hint.TextAlign = ContentAlignment.MiddleLeft;
        hint.AutoEllipsis = true;
        undo = ActionButton("Undo", delegate {
            if (marks.Count > 0) marks.RemoveAt(marks.Count - 1);
            LayoutReview();
        });
        write = ActionButton("Write", delegate {
            note.Visible = !note.Visible;
            LayoutReview();
            if (note.Visible) note.Focus();
        });
        cancel = ActionButton("Cancel", delegate { Close(); });
        send = ActionButton("Send", Submit);
        send.BackColor = accent;
        send.ForeColor = background;
        note.Multiline = true;
        note.AcceptsReturn = true;
        note.MaxLength = 4096;
        note.ScrollBars = ScrollBars.Vertical;
        note.Font = new Font("Segoe UI", 13, FontStyle.Regular);
        note.Visible = false;
        Controls.Add(note);
        Resize += delegate { anchor = null; LayoutReview(); };
        Shown += delegate { LayoutReview(); };
        MouseCaptureChanged += delegate { if (!Capture) { anchor = null; Invalidate(); } };
        WindowState = FormWindowState.Maximized;
    }

    void LayoutReview() {
        int pad = Math.Max(6, unit / 6), w = ClientSize.Width;
        int button = Math.Min(2 * unit, (w - 5 * pad) / 5);
        int h = unit + 2 * pad;
        bar.SetBounds(0, 0, w, h);
        int x = w;
        foreach (Button b in new[] { send, cancel, write, undo }) {
            x -= button + pad;
            b.SetBounds(x, pad, button, unit);
        }
        hint.SetBounds(pad, pad, Math.Max(1, x - 2 * pad), unit);
        undo.Enabled = marks.Count > 0;
        write.Text = note.Visible ? "Mark" : (note.TextLength > 0 ? "Edit" : "Write");
        hint.Text = note.Visible ? "Paused   /   Describe the issue. Mark returns to the frame." :
            "Paused   /   Drag to mark, tap to pinpoint   /   " + marks.Count + " selected";
        // Keep text and every action above the handheld's virtual keyboard.
        if (note.Visible) {
            int height = Math.Max(60, Math.Min(3 * unit, ClientSize.Height * 4 / 10 - h));
            note.SetBounds(pad, h, w - 2 * pad, height);
            h += height + pad;
        }
        viewport = Areas.Fit(frame.Size, new Rectangle(0, h, w, Math.Max(1, ClientSize.Height - h)));
        Invalidate();
    }

    protected override void OnKeyDown(KeyEventArgs e) {
        if (e.KeyCode == Keys.Escape) {
            e.SuppressKeyPress = true;
            if (note.Visible) write.PerformClick(); else Close();
        } else if (e.Control && e.KeyCode == Keys.Enter) {
            e.SuppressKeyPress = true;
            send.PerformClick();
        } else if (!note.Visible && e.Control && e.KeyCode == Keys.Z) {
            e.SuppressKeyPress = true;
            undo.PerformClick();
        }
        base.OnKeyDown(e);
    }

    protected override void OnMouseDown(MouseEventArgs e) {
        base.OnMouseDown(e);
        if (e.Button != MouseButtons.Left || saving || !viewport.Contains(e.Location) || marks.Count >= 24) return;
        current = e.Location;
        anchor = current;
        Capture = true;
    }

    protected override void OnMouseMove(MouseEventArgs e) {
        base.OnMouseMove(e);
        if (anchor.HasValue) { current = e.Location; Invalidate(); }
    }

    protected override void OnMouseUp(MouseEventArgs e) {
        if (anchor.HasValue && e.Button == MouseButtons.Left && !saving) {
            Rectangle r = Areas.FromDrag(frame.Size, viewport, anchor.Value, e.Location, unit / 2);
            if (r.Width > 0 && r.Height > 0) marks.Add(r);
            anchor = null;
            Capture = false;
            LayoutReview();
        }
        base.OnMouseUp(e);
    }

    void Mark(Graphics g, Rectangle r, int number, Rectangle box) {
        float s = (float)box.Width / frame.Width, t = (float)box.Height / frame.Height;
        float x = box.X + r.X * s, y = box.Y + r.Y * t;
        float line = Math.Max(2, box.Width / 640f);
        using (Pen outer = new Pen(background, line + 2))
        using (Pen inner = new Pen(accent, line))
        using (Brush gold = new SolidBrush(accent))
        using (Font tag = new Font("Segoe UI", line * 6, FontStyle.Bold, GraphicsUnit.Pixel)) {
            g.DrawRectangle(outer, x, y, r.Width * s, r.Height * t);
            g.DrawRectangle(inner, x, y, r.Width * s, r.Height * t);
            float size = line * 11;
            x = Math.Min(box.Right - size, x);
            y = y - size >= box.Top ? y - size : Math.Min(box.Bottom - size, y);
            g.FillRectangle(gold, x, y, size, size);
            g.DrawString(number.ToString(), tag, Brushes.Black, x + line, y + line);
        }
    }

    protected override void OnPaint(PaintEventArgs e) {
        base.OnPaint(e);
        e.Graphics.InterpolationMode = InterpolationMode.HighQualityBilinear;
        e.Graphics.DrawImage(frame, viewport);
        for (int i = 0; i < marks.Count; ++i) Mark(e.Graphics, marks[i], i + 1, viewport);
        if (anchor.HasValue)
            Mark(e.Graphics, Areas.FromDrag(frame.Size, viewport, anchor.Value, current, unit / 2),
                 marks.Count + 1, viewport);
    }

    string SaveReport() {
        string root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                   "Ember", "Reports");
        string id = Guid.NewGuid().ToString("N");
        string draft = Path.Combine(root, "." + id);
        string published = Path.Combine(root, id);
        Directory.CreateDirectory(draft);
        try {
            frame.Save(Path.Combine(draft, "frame.png"), ImageFormat.Png);
            if (marks.Count > 0) {
                using (Bitmap copy = new Bitmap(frame)) {
                    using (Graphics g = Graphics.FromImage(copy)) {
                        for (int i = 0; i < marks.Count; ++i) Mark(g, marks[i], i + 1, new Rectangle(Point.Empty, frame.Size));
                    }
                    copy.Save(Path.Combine(draft, "marked.png"), ImageFormat.Png);
                }
            }
            using (var log = new StreamWriter(Path.Combine(draft, "report.txt"), false, new UTF8Encoding(false))) {
                log.WriteLine("Ember / " + DateTime.UtcNow.ToString("o"));
                log.WriteLine("Seed {0}  Tick {1}  Planet {2}", state[4], state[8], state[154] == 1 ? "rift" : "classic");
                log.WriteLine("Simulation rule {0}", state[2]);
                log.WriteLine("Camera: angle {0}, altitude {1}, zoom {2}", state[34], state[35], state[36]);
                for (int i = 0; i < marks.Count; ++i)
                    log.WriteLine("Area {0}: {1}", i + 1, marks[i]);
                log.WriteLine();
                log.Write(note.Text);
            }
            Directory.Move(draft, published);
        } catch {
            // Only our unpublished attempt. Never delete an accepted report.
            foreach (string file in new[] { "frame.png", "marked.png", "report.txt" }) {
                try { File.Delete(Path.Combine(draft, file)); } catch (IOException) {}
            }
            try { Directory.Delete(draft); } catch (IOException) {}
            throw;
        }
        return published;
    }

    void Submit(object sender, EventArgs e) {
        if (saving) return;
        saving = true;
        string folder;
        anchor = null;
        try {
            folder = SaveReport();
        } catch (Exception ex) {
            saving = false;
            MessageBox.Show(this, "Not sent. Your draft is still open.\n" + ex.Message, Text);
            return;
        }
        send.Enabled = write.Enabled = cancel.Enabled = undo.Enabled = note.Enabled = false;
        hint.Text = "Saved locally. Checking for an active session...";
        int remaining = 20;
        var timer = new Timer { Interval = 100 };
        timer.Tick += delegate {
            if (--remaining > 0 && !File.Exists(Path.Combine(folder, "received"))) return;
            timer.Stop();
            timer.Dispose();
            string message = File.Exists(Path.Combine(folder, "received"))
                ? "Sent to the active Ember session." : "Queued locally for the next Ember session.";
            MessageBox.Show(this, message, "Ember report", MessageBoxButtons.OK, MessageBoxIcon.Information);
            Close();
        };
        timer.Start();
    }

    [DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();

    [STAThread]
    static int Main(string[] args) {
        if (args.Length == 1 && args[0] == "--geometry") {
            Size world = new Size(1600, 900);
            Rectangle box = Areas.Fit(world, new Rectangle(0, 100, 800, 700));
            if (box != new Rectangle(0, 225, 800, 450)) return 1;
            if (Areas.FromDrag(world, box, new Point(500, 400), new Point(400, 300), 20) != new Rectangle(800, 150, 200, 200)) return 2;
            if (Areas.FromDrag(world, box, new Point(100, 275), new Point(900, 999), 20) != new Rectangle(200, 100, 1400, 800)) return 3;
            if (Areas.FromDrag(world, box, box.Location, box.Location, 20) != new Rectangle(0, 0, 40, 40)) return 4;
            if (Areas.FromDrag(world, box, new Point(500, 300), new Point(100, 300), 20) != new Rectangle(200, 110, 800, 80)) return 5;
            if (Areas.FromDrag(world, box, new Point(200, 300), new Point(200, 400), 20) != new Rectangle(360, 150, 80, 200)) return 6;
            return 0;
        }
        try {
            using (var reader = new BinaryReader(Console.OpenStandardInput())) {
                if (Encoding.ASCII.GetString(reader.ReadBytes(8)) != "TRMREP01") return 2;
                int width = reader.ReadInt32(), height = reader.ReadInt32(), rgba = reader.ReadInt32();
                if (width <= 0 || height <= 0 || (long)width * height > 33554432 || (rgba != 0 && rgba != 1)
                        || reader.ReadInt32() != 192) return 3;
                var words = new int[192];
                for (int i = 0; i < words.Length; ++i) words[i] = reader.ReadInt32();
                if (words[191] != int.MinValue || words[30] != 1) return 4;
                int length = width * height * 4;
                byte[] data = reader.ReadBytes(length);
                if (data.Length != length) return 5;
                if (rgba == 1) for (int i = 0; i < length; i += 4) {
                    byte r = data[i]; data[i] = data[i+2]; data[i+2] = r;
                }
                SetProcessDPIAware();
                Application.EnableVisualStyles();
                using (Bitmap image = new Bitmap(width, height, PixelFormat.Format32bppRgb)) {
                    BitmapData raw = image.LockBits(new Rectangle(0, 0, width, height),
                        ImageLockMode.WriteOnly, PixelFormat.Format32bppRgb);
                    try { Marshal.Copy(data, 0, raw.Scan0, length); }
                    finally { image.UnlockBits(raw); }
                    Application.Run(new Review(image, words));
                }
            }
            return 0;
        } catch (Exception ex) {
            MessageBox.Show(ex.Message, "Ember report could not open");
            return 6;
        }
    }
}
