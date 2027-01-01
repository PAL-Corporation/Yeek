import java.io.BufferedReader;
import java.io.InputStreamReader;

public class ServerFixture {
    public static void main(String[] args) throws Exception {
        System.out.println("Fixture ready");
        BufferedReader input = new BufferedReader(new InputStreamReader(System.in));
        String line;
        boolean ignoreStop = false;
        boolean delaySave = false;
        while ((line = input.readLine()) != null) {
            if (line.equals("ignore-stop")) { ignoreStop = true; continue; }
            if (line.equals("delay-save")) { delaySave = true; continue; }
            if (line.equals("stop")) { if (ignoreStop) continue; break; }
            if (line.equals("save-all flush")) {
                if (delaySave) { Thread.sleep(1500); delaySave = false; }
                System.out.println("Saved the game");
                continue;
            }
            System.out.println("Echo: " + line);
        }
    }
}
