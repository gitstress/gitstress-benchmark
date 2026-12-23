// A broadcast server with real TCP connections, for the rule go/blocking-under-lock.
//
// Nine clients read as fast as they can. One reads slowly, like a phone on a bad network. The publisher offers
// 2,000 messages of 4 KB per second. Printed: how many messages per second reach one fast client.
//
//	before: Broadcast holds the lock and waits for every client, so the slow one sets the speed for all
//	after:  a client whose queue is full misses the message, and nobody waits
package main

import (
	"flag"
	"fmt"
	"io"
	"net"
	"sync"
	"sync/atomic"
	"time"
)

const (
	message = 4096
	offered = 2000
	fast    = 9
	queue   = 256
)

type hub struct {
	mu      sync.Mutex
	clients []chan []byte
}

func (h *hub) broadcastBefore(m []byte) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, c := range h.clients {
		c <- m // what the rule finds
	}
}

func (h *hub) broadcastAfter(m []byte) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, c := range h.clients {
		select { // the fix
		case c <- m:
		default:
		}
	}
}

func must(err error) {
	if err != nil {
		panic(err)
	}
}

func main() {
	variant := flag.String("variant", "before", "before or after")
	slow := flag.Int("slow", 50, "messages per second the slow client reads")
	flag.Parse()

	h := &hub{}
	l, err := net.Listen("tcp", "127.0.0.1:0")
	must(err)
	var received atomic.Int64
	for i := 0; i <= fast; i++ {
		c, err := net.Dial("tcp", l.Addr().String())
		must(err)
		s, err := l.Accept()
		must(err)
		must(s.(*net.TCPConn).SetWriteBuffer(16 << 10))
		must(c.(*net.TCPConn).SetReadBuffer(16 << 10))
		q := make(chan []byte, queue)
		h.clients = append(h.clients, q)
		go func() {
			for m := range q {
				if _, err := s.Write(m); err != nil {
					return
				}
			}
		}()
		go func(slowOne bool) {
			buf, start := make([]byte, message), time.Now()
			for n := 1; ; n++ {
				if _, err := io.ReadFull(c, buf); err != nil {
					return
				}
				if slowOne {
					time.Sleep(time.Until(start.Add(time.Duration(n) * time.Second / time.Duration(*slow))))
				} else {
					received.Add(1)
				}
			}
		}(i == fast)
	}

	send := h.broadcastBefore
	if *variant == "after" {
		send = h.broadcastAfter
	}
	go func() {
		m, start := make([]byte, message), time.Now()
		for n := 0; ; n++ {
			if early := time.Until(start.Add(time.Duration(n) * time.Second / offered)); early > 0 {
				time.Sleep(early)
			} else if early < -100*time.Millisecond {
				start, n = time.Now(), 0 // it was held up: go on at the same rate, do not catch up
			}
			send(m)
		}
	}()

	time.Sleep(1500 * time.Millisecond) // until every buffer of the slow client is full
	from, t := received.Load(), time.Now()
	time.Sleep(1500 * time.Millisecond)
	fmt.Printf("%.2f\n", float64(received.Load()-from)/fast/time.Since(t).Seconds())
}
