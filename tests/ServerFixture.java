import java.io.BufferedReader;
import java.io.InputStreamReader;

public class ServerFixture {
    public static void main(String[] args) throws Exception {
        System.out.println("Fixture ready");
        BufferedReader input = new BufferedReader(new InputStreamReader(System.in));
        String line;
        while ((line = input.readLine()) != null) {
            if (line.equals("stop")) break;
            System.out.println("Echo: " + line);
        }
    }
}
