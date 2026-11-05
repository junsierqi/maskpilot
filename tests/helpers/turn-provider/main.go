package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net"
	"os"
	"os/signal"
	"syscall"

	"github.com/pion/turn/v5"
)

func main() {
	listen := flag.String("listen", "127.0.0.1:0", "Loopback TCP listener")
	relay := flag.String("relay-ip", "", "Local IPv4 relay address")
	user := flag.String("user", "maskpilot", "Test username")
	realm := flag.String("realm", "maskpilot.test", "Test realm")
	flag.Parse()
	password := os.Getenv("MASKPILOT_TEST_TURN_PASSWORD")
	host, _, err := net.SplitHostPort(*listen)
	ip := net.ParseIP(*relay)
	if err != nil || host != "127.0.0.1" || ip == nil || ip.To4() == nil || ip.IsLoopback() || password == "" {
		fmt.Fprintln(os.Stderr, "Loopback ingress, local non-loopback IPv4 relay and test password are required")
		os.Exit(1)
	}
	listener, err := net.Listen("tcp4", *listen)
	if err != nil {
		panic(err)
	}
	key := turn.GenerateAuthKey(*user, *realm, password)
	server, err := turn.NewServer(turn.ServerConfig{
		Realm: *realm,
		AuthHandler: func(request *turn.RequestAttributes) (string, []byte, bool) {
			if request.Username == *user {
				return request.Username, key, true
			}
			return "", nil, false
		},
		ListenerConfigs: []turn.ListenerConfig{{
			Listener: listener,
			RelayAddressGenerator: &turn.RelayAddressGeneratorStatic{
				RelayAddress: ip,
				Address:      ip.String(),
			},
		}},
	})
	if err != nil {
		listener.Close()
		panic(err)
	}
	defer server.Close()
	json.NewEncoder(os.Stdout).Encode(map[string]any{"port": listener.Addr().(*net.TCPAddr).Port, "relayIp": ip.String(), "transport": "tcp"})
	done := make(chan os.Signal, 1)
	signal.Notify(done, os.Interrupt, syscall.SIGTERM)
	go func() { io.Copy(io.Discard, os.Stdin); done <- syscall.SIGTERM }()
	<-done
}
