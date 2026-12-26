# Video components

[Home](../../README.md) · [Source format](../../wiki/design/artifact.md) · [Display registers](../bus/README.md)

These components work with a 64 × 32 monochrome screen. Each scan writes 256 bytes in row order. In each byte bit 7 is the leftmost pixel. The destination address is `8 × row + byte_column`.

## Background and timing

| Component | Inputs in order | Outputs |
| --- | --- | --- |
| [FrameReader](frame_reader.fab) | `pause reverse restart` | Cartridge `address`, display `destination`, `write` and `boundary` |
| [Scroll64x32](scroll.fab) | `address scroll_x scroll_y` | Eight adjacent `pixels` read from ROM with wrapping on both axes |
| [Scan64x32](scan.fab) | `reset page scroll_x scroll_y` | `active_page`, `destination`, `pixels`, `write` and `boundary` |

[FrameReader](../../samples/animation/board.fab) advances automatically through 256 cartridge pages. [Scan64x32](../../samples/scrolling/board.fab) selects one page from an external register. Its active page starts at 1. It samples the next page and both scroll offsets together as the last byte is written. `boundary` is high on that edge. Reset returns to page 1, clears both offsets and suppresses writes.

## Position an 8 × 8 sprite

[Sprite8x8](sprite.fab) reads one row of a sprite and aligns it with the current destination byte. Connect the inputs in declaration order.

| Input | Width | Meaning |
| --- | ---: | --- |
| `destination` | 8 | Current byte address from the scanner |
| `x`, `y` | 6, 5 | Top left corner in screen pixels |
| `enable` | 1 | Low hides the sprite |
| `shape`, `ink` | 8 each | Opacity and color of the source row, bit 7 first |

The three-bit `row` output is the low three bits of the difference between the scan row and `y`. It depends only on the address and the vertical position. You can feed it back through combinational ROM reads to get `shape` and `ink` without creating a logic cycle. The [sprite board](../../samples/sprites/board.fab) uses separate eight-byte tables for the two planes.

| Shape bit | Ink bit | Result |
| --- | --- | --- |
| 0 | Either | Transparent |
| 1 | 0 | Opaque black |
| 1 | 1 | Opaque lit pixel |

The outputs `mask` and `pixels` cover only the current byte. Both are zero when hidden or outside the sprite. A sprite at x = 61 spans three pixels at the right edge and five at the left. The same wrap applies vertically.

## Combine two layers

[SpritePair](sprite.fab) takes `background mask_a pixels_a mask_b pixels_b front_a`. All inputs are bytes except the one-bit priority selector. `front_a` high gives A priority over B. Uncovered pixels retain their background color. `pixels` is the final byte for display RAM.

The one-bit `collision` output is high if both masks cover at least one common pixel in that byte. Opaque black pixels count. Priority and ink never affect collision.

[FrameCollision](collision.fab) takes `reset write boundary collision accept`. It remembers overlap on any enabled write. On `boundary` it includes that edge's write, publishes the result as `hit` and clears the accumulator. A low `accept` on the boundary publishes zero, useful when software has already replaced one of the objects. The result holds until the next boundary. Synchronous reset clears both the result and the accumulator.
