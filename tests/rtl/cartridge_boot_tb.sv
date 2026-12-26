// Run from the repository root with the RTL generated from board.fab.
module cartridge_boot_tb;
    logic clk = 0;
    logic reset, button, enable;
    logic [63:0] media;
    wire stall, accept;
    wire [7:0] pixels, frame;

    fabrica board (
        .clk(clk), .media(media),
        .in_0(reset), .in_1(button), .in_2(enable),
        .n_22(stall), .n_38(accept),
        .n_50(pixels), .n_51(frame)
    );

    initial begin
        int fd, octet;
        fd = $fopen("samples/cartridge_boot/program.rom", "rb");
        if (fd == 0) $fatal(1, "cannot open cartridge");
        for (int i = 0; i < 8; ++i) begin
            octet = $fgetc(fd);
            if (octet < 0) $fatal(1, "short cartridge");
            media[8*i +: 8] = octet[7:0];
        end
        if ($fgetc(fd) >= 0) $fatal(1, "long cartridge");
        $fclose(fd);

        enable = 1;
        for (int tick = 0; tick <= 20; ++tick) begin
            reset = tick == 0;
            button = tick >= 6;
            #1;
            if (accept !== (tick == 3 || tick == 12))
                $fatal(1, "wrong display acceptance before edge %0d", tick);
            if (stall !== ((tick >= 7 && tick <= 11) || tick >= 16))
                $fatal(1, "wrong CPU stall before edge %0d", tick);
            clk = 1;
            #1;
            if (pixels !== (tick < 11 ? 8'h00 : tick < 20 ? 8'ha5 : 8'h5a))
                $fatal(1, "unexpected pixels %h after edge %0d", pixels, tick);
            clk = 0;
        end
        enable = 0;
        #1;
        if (pixels !== 8'h00 || frame !== 8'h5a)
            $fatal(1, "panel blanking changed frame storage");
        $display("cartridge_boot passed");
        $finish;
    end
endmodule
